import { useEffect, useMemo, useState } from 'preact/hooks';
import { CombinatorStats, useStore } from '../store';
import { Codicon } from '../components/Codicon';

type ConversionDirection = 'lambdaToSki' | 'skiToLambda';
type LambdaAlgorithm = 'kiselyov' | 'naive';

const selectBase =
    'bg-[#2d2d2d] border border-[#444] px-2.5 h-[30px] rounded text-white text-sm outline-none focus:border-blue-500 cursor-pointer shrink-0';

const btnBase =
    'bg-[#333] hover:bg-[#444] disabled:opacity-40 disabled:cursor-not-allowed border border-[#555] px-3 h-[30px] rounded text-white text-sm transition-colors cursor-pointer flex items-center gap-1.5 shrink-0';

const StatsLine = ({ stats }: { stats: CombinatorStats | null }) => {
    if (!stats) {
        return (
            <div className="shrink-0 px-4 py-2 border-t border-[#333] text-xs font-mono text-gray-500 select-none">
                Combs: -- · Nodes: -- · Depth: --
            </div>
        );
    }

    const counts = [
        `S:${stats.s_count.toLocaleString()}`,
        `K:${stats.k_count.toLocaleString()}`,
        `I:${stats.i_count.toLocaleString()}`,
        `B:${stats.b_count.toLocaleString()}`,
        `C:${stats.c_count.toLocaleString()}`,
        ...(stats.prim_count > 0 ? [`Lit:${stats.prim_count.toLocaleString()}`] : []),
    ].join(' ');

    return (
        <div className="shrink-0 px-4 py-2 border-t border-[#333] text-xs font-mono text-gray-500 flex flex-wrap items-center gap-x-2.5 gap-y-1 select-none">
            <span>Combs: {stats.leaf_count.toLocaleString()}</span>
            <span>·</span>
            <span>Nodes: {stats.node_count.toLocaleString()}</span>
            <span>·</span>
            <span>Depth: {stats.tree_depth.toLocaleString()}</span>
            <span>·</span>
            <span>{counts}</span>
        </div>
    );
};

export const ConverterPanel = ({ sourceId }: { sourceId: number }) => {
    const source = useStore(state => state.sources[sourceId]);
    const updateSource = useStore(state => state.updateSource);
    const convertLambdaToSki = useStore(state => state.convertLambdaToSki);
    const convertSkiToLambda = useStore(state => state.convertSkiToLambda);
    const loadLambdaFromSki = useStore(state => state.loadLambdaFromSki);

    const [direction, setDirection] = useState<ConversionDirection>('lambdaToSki');
    const [algorithm, setAlgorithm] = useState<LambdaAlgorithm>('kiselyov');

    const activeStepIndex = useMemo(() => {
        if (!source) return 0;
        return Math.min(source.selectedChainStep ?? 0, Math.max(0, source.reductionSteps.length - 1));
    }, [source?.selectedChainStep, source?.reductionSteps.length]);

    const activeStepExpression = useMemo(() => {
        if (!source || !source.reductionSteps.length) return '';
        const stepTokens = source.reductionSteps[activeStepIndex];
        if (!Array.isArray(stepTokens)) return '';
        return stepTokens.map((t: any) => t.text).join('');
    }, [source?.reductionSteps, activeStepIndex]);

    const effectiveSkiInput = useMemo(() => {
        if (!source) return '';
        if (source.skiConvertSource === 'step' && activeStepExpression) {
            return activeStepExpression;
        }
        return source.skiInput;
    }, [source?.skiConvertSource, source?.skiInput, activeStepExpression]);

    useEffect(() => {
        if (!source || direction !== 'lambdaToSki') return;
        const timer = setTimeout(() => {
            convertLambdaToSki(sourceId);
        }, 200);
        return () => clearTimeout(timer);
    }, [direction, source?.lambdaInput, sourceId, convertLambdaToSki]);

    useEffect(() => {
        if (!source || direction !== 'skiToLambda') return;
        const timer = setTimeout(() => {
            convertSkiToLambda(sourceId, effectiveSkiInput);
        }, 200);
        return () => clearTimeout(timer);
    }, [direction, effectiveSkiInput, sourceId, convertSkiToLambda]);

    if (!source) return <div className="p-2 text-red-400 text-xs">Source deleted.</div>;

    const activeVariant =
        algorithm === 'kiselyov'
            ? source.lambdaConversion?.kiselyov ?? null
            : source.lambdaConversion?.naive ?? null;

    const decompiledLambda = source.skiConversion?.lambda ?? null;

    const activeOutput = direction === 'lambdaToSki' ? activeVariant?.ski ?? null : decompiledLambda;
    const activeError =
        direction === 'lambdaToSki'
            ? source.lambdaConversion?.error ?? activeVariant?.error ?? null
            : source.skiConversion?.error ?? null;
    const activeStats =
        direction === 'lambdaToSki' ? activeVariant?.stats ?? null : source.skiConversion?.stats ?? null;

    const effectiveSkiSource =
        source.skiConvertSource === 'step' && source.reductionSteps.length > 0 ? 'step' : 'input';

    const handleConvertToSki = () => {
        if (!decompiledLambda) return;
        loadLambdaFromSki(sourceId, decompiledLambda);
        setDirection('lambdaToSki');
    };

    return (
        <div className="flex flex-col h-full w-full bg-[#1e1e1e] text-gray-300 text-sm">
            <div className="flex flex-col shrink-0 border-b border-[#333] p-3 bg-[#252526] gap-3">
                <div className="flex flex-wrap items-center gap-2 w-full">
                    <select
                        value={direction}
                        onChange={e => setDirection(e.currentTarget.value as ConversionDirection)}
                        className={selectBase}
                    >
                        <option value="lambdaToSki">λ → SKI</option>
                        <option value="skiToLambda">SKI → λ</option>
                    </select>

                    {direction === 'lambdaToSki' ? (
                        <select
                            value={algorithm}
                            onChange={e => setAlgorithm(e.currentTarget.value as LambdaAlgorithm)}
                            className={selectBase}
                        >
                            <option value="kiselyov">Kiselyov</option>
                            <option value="naive">Naive</option>
                        </select>
                    ) : (
                        <>
                            <select
                                value={effectiveSkiSource}
                                onChange={e =>
                                    updateSource(sourceId, {
                                        skiConvertSource: e.currentTarget.value as 'input' | 'step',
                                    })
                                }
                                className={selectBase}
                            >
                                <option value="input">Input</option>
                                <option value="step" disabled={!source.reductionSteps.length}>
                                    Step {(activeStepIndex + 1).toString().padStart(2, '0')}
                                </option>
                            </select>

                            <div className="flex-1" />

                            <button
                                type="button"
                                disabled={!decompiledLambda}
                                onClick={handleConvertToSki}
                                className={btnBase}
                                title="Switch to λ → SKI with this expression"
                            >
                                <Codicon name="arrow-swap" className="text-gray-400 shrink-0" />
                                <span>Convert to SKI</span>
                            </button>
                        </>
                    )}
                </div>

                {direction === 'lambdaToSki' && (
                    <textarea
                        value={source.lambdaInput}
                        onChange={e => updateSource(sourceId, { lambdaInput: e.currentTarget.value })}
                        placeholder="Enter closed λ-expression (e.g. \x.\y.y x)..."
                        className="w-full bg-[#1e1e1e] border border-[#444] text-[#d4d4d4] p-2 font-mono text-sm resize-y min-h-[54px] focus:outline-none focus:border-blue-500 rounded"
                        spellcheck={false}
                        rows={2}
                    />
                )}
            </div>

            <div className="flex-1 overflow-auto p-4 font-mono text-sm leading-relaxed break-all">
                {activeError ? (
                    <div className="text-red-400 break-words">{activeError}</div>
                ) : activeOutput ? (
                    <div className="text-gray-200">{activeOutput}</div>
                ) : (
                    <div className="text-gray-500 text-center mt-10 break-normal">Waiting for input...</div>
                )}
            </div>

            <StatsLine stats={activeStats} />
        </div>
    );
};
