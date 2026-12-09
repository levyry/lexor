import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '../store';
import { runWorkerTask } from '../workers/workerClient';

const DEFAULT_LAMBDA = '\\x.\\y.\\z.x z (y z)';
const selectCls = 'bg-[#2d2d2d] border border-[#444] px-2.5 h-[30px] rounded text-white text-sm outline-none focus:border-blue-500 cursor-pointer shrink-0';

interface CompiledVariant {
    ski: string | null;
    error: string | null;
}

interface LambdaResult {
    kiselyov: CompiledVariant | null;
    naive: CompiledVariant | null;
    error: string | null;
}

interface SkiResult {
    lambda: string | null;
    error: string | null;
}

const VariantPane = ({ title, variant }: { title: string; variant: CompiledVariant | null }) => (
    <div className="flex flex-col min-h-0 overflow-hidden">
        <div className="px-4 py-2 text-xs text-gray-400 border-b border-[#333] bg-[#252526]/60 shrink-0">
            {title}
        </div>
        <div className="flex-1 overflow-auto p-4 font-mono text-sm leading-relaxed break-all">
            {variant?.error ? (
                <div className="text-red-400 break-words">{variant.error}</div>
            ) : variant?.ski ? (
                <div className="text-gray-200">{variant.ski}</div>
            ) : (
                <div className="text-gray-500 break-normal">Waiting for input...</div>
            )}
        </div>
    </div>
);

export const ConverterPanel = ({ sourceId, panelId: initialPanelId }: { sourceId: number; panelId?: string }) => {
    const source = useStore(s => s.sources[sourceId]);
    const [panelId] = useState(() => initialPanelId || Math.random().toString(36).slice(2));
    const lambdaInput = useStore(s => s.lambdaInputs[panelId] ?? DEFAULT_LAMBDA);
    const setLambdaInput = useStore(s => s.setLambdaInput);

    const [direction, setDirection] = useState<'lambdaToSki' | 'skiToLambda'>('lambdaToSki');
    const [skiSourceMode, setSkiSourceMode] = useState<'input' | 'step'>('input');
    const [lambdaResult, setLambdaResult] = useState<LambdaResult>({ kiselyov: null, naive: null, error: null });
    const [skiResult, setSkiResult] = useState<SkiResult>({ lambda: null, error: null });
    const seqRef = useRef(0);

    const stepIdx = source ? Math.min(source.selectedChainStep ?? 0, Math.max(0, source.reductionSteps.length - 1)) : 0;
    const stepTokens = source?.reductionSteps[stepIdx];
    const stepExpr = Array.isArray(stepTokens) ? stepTokens.map((t: any) => t.text).join('') : '';
    const skiInput = source ? (skiSourceMode === 'step' && stepExpr ? stepExpr : source.skiInput) : '';

    useEffect(() => {
        if (!source) return;
        const timer = setTimeout(async () => {
            const seq = ++seqRef.current;
            try {
                if (direction === 'lambdaToSki') {
                    const res = await runWorkerTask({ type: 'LambdaToSki', source_id: sourceId, input: lambdaInput });
                    if (seqRef.current === seq) {
                        setLambdaResult({ kiselyov: res.kiselyov ?? null, naive: res.naive ?? null, error: res.error ?? null });
                    }
                } else {
                    const res = await runWorkerTask({ type: 'SkiToLambda', source_id: sourceId, input: skiInput });
                    if (seqRef.current === seq) {
                        setSkiResult({ lambda: res.lambda ?? null, error: res.error ?? null });
                    }
                }
            } catch (e) {
                if (seqRef.current !== seq) return;
                const msg = e instanceof Error ? e.message : String(e);
                if (direction === 'lambdaToSki') setLambdaResult({ kiselyov: null, naive: null, error: msg });
                else setSkiResult({ lambda: null, error: msg });
            }
        }, 200);
        return () => clearTimeout(timer);
    }, [direction, lambdaInput, skiInput, sourceId, Boolean(source)]);

    if (!source) return <div className="p-2 text-red-400 text-xs">Source deleted.</div>;

    const effectiveSkiSource = skiSourceMode === 'step' && source.reductionSteps.length > 0 ? 'step' : 'input';

    return (
        <div className="flex flex-col h-full w-full bg-[#1e1e1e] text-gray-300 text-sm">
            <div className="flex flex-col shrink-0 border-b border-[#333] p-3 bg-[#252526] gap-3">
                <div className="flex flex-wrap items-center gap-2 w-full">
                    <select value={direction} onChange={e => setDirection(e.currentTarget.value as any)} className={selectCls}>
                        <option value="lambdaToSki">λ → SKI</option>
                        <option value="skiToLambda">SKI → λ</option>
                    </select>

                    {direction === 'skiToLambda' && (
                        <select
                            value={effectiveSkiSource}
                            onChange={e => setSkiSourceMode(e.currentTarget.value as 'input' | 'step')}
                            className={selectCls}
                        >
                            <option value="input">Input</option>
                            <option value="step" disabled={!source.reductionSteps.length}>
                                Active step
                            </option>
                        </select>
                    )}
                </div>

                {direction === 'lambdaToSki' && (
                    <textarea
                        value={lambdaInput}
                        onChange={e => setLambdaInput(panelId, e.currentTarget.value)}
                        placeholder="Enter closed λ-expression (e.g. \x.\y.y x)..."
                        className="w-full bg-[#1e1e1e] border border-[#444] text-[#d4d4d4] p-2 font-mono text-sm resize-y min-h-[54px] focus:outline-none focus:border-blue-500 rounded"
                        spellcheck={false}
                        rows={2}
                    />
                )}
            </div>

            {direction === 'lambdaToSki' ? (
                lambdaResult.error ? (
                    <div className="flex-1 overflow-auto p-4 font-mono text-sm text-red-400 break-words">
                        {lambdaResult.error}
                    </div>
                ) : (
                    <div className="@container flex-1 min-h-0 flex flex-col">
                        <div className="flex-1 min-h-0 grid grid-cols-1 @lg:grid-cols-2 divide-y @lg:divide-y-0 @lg:divide-x divide-[#333]">
                            <VariantPane title="Kiselyov" variant={lambdaResult.kiselyov} />
                            <VariantPane title="Naive" variant={lambdaResult.naive} />
                        </div>
                    </div>
                )
            ) : (
                <div className="flex-1 overflow-auto p-4 font-mono text-sm leading-relaxed break-all">
                    {skiResult.error ? (
                        <div className="text-red-400 break-words">{skiResult.error}</div>
                    ) : skiResult.lambda ? (
                        <div className="text-gray-200">{skiResult.lambda}</div>
                    ) : (
                        <div className="text-gray-500 text-center mt-10 break-normal">Waiting for input...</div>
                    )}
                </div>
            )}
        </div>
    );
};
