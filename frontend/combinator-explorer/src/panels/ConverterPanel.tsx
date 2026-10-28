import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CombinatorStats, CompiledSkiVariant, useStore } from '../store';
import { Codicon } from '../components/Codicon';

const LAMBDA_PRESETS = [
    { label: 'S', title: 'S combinator: \\x.\\y.\\z.x z (y z)', val: '(\\x.\\y.\\z.x z (y z))' },
    { label: 'K', title: 'K combinator: \\x.\\y.x', val: '(\\x.\\y.x)' },
    { label: 'I', title: 'I combinator: \\x.x', val: '(\\x.x)' },
    { label: 'B', title: 'B combinator: \\x.\\y.\\z.x (y z)', val: '(\\x.\\y.\\z.x (y z))' },
    { label: 'C', title: 'C combinator: \\x.\\y.\\z.x z y', val: '(\\x.\\y.\\z.x z y)' },
    { label: 'Flip', title: 'Flipped application (Oleg §1): \\x.\\y.y x', val: '\\x.\\y.y x' },
];

const COMB_BADGES: { key: keyof CombinatorStats; label: string; bg: string; border: string }[] = [
    { key: 's_count', label: 'S', bg: '#963232', border: '#ff6464' },
    { key: 'k_count', label: 'K', bg: '#326496', border: '#6496ff' },
    { key: 'i_count', label: 'I', bg: '#329632', border: '#64ff64' },
    { key: 'b_count', label: 'B', bg: '#966432', border: '#ffb464' },
    { key: 'c_count', label: 'C', bg: '#963296', border: '#ff64ff' },
    { key: 'prim_count', label: 'Lit', bg: '#92400e', border: '#f59e0b' },
];

const smallBtn =
    'bg-[#333] hover:bg-[#444] disabled:opacity-40 disabled:cursor-not-allowed border border-[#555] px-2 h-[24px] rounded text-gray-200 hover:text-white text-[11px] font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0';

const StatsFooter = ({ stats, includeZero = false }: { stats: CombinatorStats | null; includeZero?: boolean }) => {
    if (!stats) {
        return (
            <div className="flex items-center justify-between text-[11px] text-gray-500 font-mono pt-1.5 border-t border-[#333]/80 select-none">
                <span>Combs: -- · Nodes: -- · Depth: --</span>
            </div>
        );
    }

    const visibleBadges = COMB_BADGES.filter(b => {
        if (b.key === 'prim_count') return stats.prim_count > 0;
        return includeZero || stats[b.key] > 0;
    });

    return (
        <div className="flex flex-col gap-1.5 pt-2 border-t border-[#333]/80">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-gray-400 font-mono select-none">
                <span>
                    Combs: <strong className="text-gray-200">{stats.leaf_count.toLocaleString()}</strong>
                </span>
                <span>
                    Nodes: <strong className="text-gray-200">{stats.node_count.toLocaleString()}</strong>
                </span>
                <span>
                    Depth: <strong className="text-gray-200">{stats.tree_depth.toLocaleString()}</strong>
                </span>
            </div>
            {visibleBadges.length > 0 && (
                <div className="flex flex-wrap gap-1 font-mono text-[10px] select-none">
                    {visibleBadges.map(b => {
                        const count = stats[b.key];
                        return (
                            <span
                                key={b.key}
                                style={{
                                    backgroundColor: count > 0 ? b.bg : '#2a2a2a',
                                    borderColor: count > 0 ? b.border : '#444',
                                }}
                                className={`px-1.5 py-0.5 rounded border text-white ${count === 0 ? 'opacity-45' : ''}`}
                            >
                                {b.label}: {count.toLocaleString()}
                            </span>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

interface AlgorithmCardProps {
    title: string;
    basisTag: string;
    subtitle: string;
    variant: CompiledSkiVariant | null;
    comparisonBadge?: string | null;
    comparisonTone?: 'good' | 'warn';
    onLoadToWorksheet: (ski: string) => void;
}

const AlgorithmCard = ({
    title,
    basisTag,
    subtitle,
    variant,
    comparisonBadge,
    comparisonTone = 'warn',
    onLoadToWorksheet,
}: AlgorithmCardProps) => {
    const [copied, setCopied] = useState(false);
    const [loaded, setLoaded] = useState(false);

    const ski = variant?.ski ?? null;
    const err = variant?.error ?? null;
    const stats = variant?.stats ?? null;

    const handleCopy = async () => {
        if (!ski) return;
        try {
            await navigator.clipboard.writeText(ski);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
        } catch (e) {
            console.error('Copy failed:', e);
        }
    };

    const handleLoad = () => {
        if (!ski) return;
        onLoadToWorksheet(ski);
        setLoaded(true);
        setTimeout(() => setLoaded(false), 1200);
    };

    return (
        <div className="flex flex-col bg-[#252526] border border-[#3c3c3c] rounded p-2.5 gap-2 min-w-0">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-gray-100 font-bold text-xs">{title}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#1e1e1e] border border-[#444] text-gray-400">
                            {basisTag}
                        </span>
                        {comparisonBadge && (
                            <span
                                className={`text-[10px] font-mono px-1.5 py-0.2 rounded border ${
                                    comparisonTone === 'good'
                                        ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-300'
                                        : 'bg-amber-950/60 border-amber-700/70 text-amber-300'
                                }`}
                            >
                                {comparisonBadge}
                            </span>
                        )}
                    </div>
                    <div className="text-[11px] text-gray-500 truncate mt-0.5" title={subtitle}>
                        {subtitle}
                    </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    <button
                        type="button"
                        disabled={!ski}
                        onClick={handleCopy}
                        className={smallBtn}
                        title="Copy compiled SKI expression"
                    >
                        <Codicon name={copied ? 'check' : 'copy'} className={copied ? 'text-emerald-400' : 'text-gray-400'} />
                    </button>
                    <button
                        type="button"
                        disabled={!ski}
                        onClick={handleLoad}
                        className={`${smallBtn} ${
                            loaded
                                ? 'bg-emerald-900/60 border-emerald-600 text-emerald-200'
                                : 'hover:bg-[#094771] hover:border-blue-500'
                        }`}
                        title="Load compiled SKI into Worksheet input"
                    >
                        <span>{loaded ? 'Loaded' : 'To Worksheet'}</span>
                        <Codicon name={loaded ? 'check' : 'arrow-right'} className="text-xs" />
                    </button>
                </div>
            </div>

            {err ? (
                <div className="bg-amber-950/30 border border-amber-800/70 text-amber-200 rounded p-2 font-mono text-xs break-words">
                    {err}
                </div>
            ) : (
                <div className="bg-[#1a1a1a] border border-[#333] rounded p-2 font-mono text-xs text-gray-200 break-all max-h-28 overflow-y-auto min-h-[36px]">
                    {ski || <span className="text-gray-600 italic">Waiting for λ-expression...</span>}
                </div>
            )}

            <StatsFooter stats={stats} />
        </div>
    );
};

export const ConverterPanel = ({ sourceId }: { sourceId: number }) => {
    const source = useStore(state => state.sources[sourceId]);
    const updateSource = useStore(state => state.updateSource);
    const convertLambdaToSki = useStore(state => state.convertLambdaToSki);
    const convertSkiToLambda = useStore(state => state.convertSkiToLambda);
    const loadSkiIntoWorksheet = useStore(state => state.loadSkiIntoWorksheet);
    const loadLambdaFromSki = useStore(state => state.loadLambdaFromSki);

    const lambdaTextareaRef = useRef<HTMLTextAreaElement>(null);
    const [copiedLambda, setCopiedLambda] = useState(false);
    const [sentToLambda, setSentToLambda] = useState(false);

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
        if (!source) return;
        const timer = setTimeout(() => {
            convertLambdaToSki(sourceId);
        }, 200);
        return () => clearTimeout(timer);
    }, [source?.lambdaInput, sourceId, convertLambdaToSki]);

    useEffect(() => {
        if (!source) return;
        const timer = setTimeout(() => {
            convertSkiToLambda(sourceId, effectiveSkiInput);
        }, 200);
        return () => clearTimeout(timer);
    }, [effectiveSkiInput, sourceId, convertSkiToLambda]);

    if (!source) return <div className="p-2 text-red-400 text-xs">Source deleted.</div>;

    const insertIntoLambdaEditor = (snippet: string, replaceAll = false) => {
        const el = lambdaTextareaRef.current;
        if (!el || replaceAll) {
            updateSource(sourceId, { lambdaInput: replaceAll ? snippet : source.lambdaInput + snippet });
            el?.focus();
            return;
        }
        const start = el.selectionStart ?? source.lambdaInput.length;
        const end = el.selectionEnd ?? source.lambdaInput.length;
        const nextValue = source.lambdaInput.slice(0, start) + snippet + source.lambdaInput.slice(end);
        updateSource(sourceId, { lambdaInput: nextValue });
        requestAnimationFrame(() => {
            el.focus();
            const cursor = start + snippet.length;
            el.setSelectionRange(cursor, cursor);
        });
    };

    const kisStats = source.lambdaConversion?.kiselyov?.stats ?? null;
    const naiveStats = source.lambdaConversion?.naive?.stats ?? null;

    let blowupBadge: string | null = null;
    if (kisStats && naiveStats && kisStats.leaf_count > 0) {
        const ratio = naiveStats.leaf_count / kisStats.leaf_count;
        if (ratio > 1.01) {
            blowupBadge = `${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)}× larger`;
        } else if (ratio === 1) {
            blowupBadge = 'Same size';
        }
    }

    const decompiledLambda = source.skiConversion?.lambda ?? null;
    const skiError = source.skiConversion?.error ?? null;
    const skiStats = source.skiConversion?.stats ?? null;

    const handleCopyLambda = async () => {
        if (!decompiledLambda) return;
        try {
            await navigator.clipboard.writeText(decompiledLambda);
            setCopiedLambda(true);
            setTimeout(() => setCopiedLambda(false), 1200);
        } catch (e) {
            console.error('Copy failed:', e);
        }
    };

    const handleSendToLambdaInput = () => {
        if (!decompiledLambda) return;
        loadLambdaFromSki(sourceId, decompiledLambda);
        setSentToLambda(true);
        setTimeout(() => setSentToLambda(false), 1200);
    };

    return (
        <div className="@container flex flex-col h-full w-full bg-[#1e1e1e] text-gray-300 text-xs overflow-y-auto p-3 gap-4">
            {/* ==================== TOP BRIDGE: LAMBDA -> SKI ==================== */}
            <section className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-blue-950/70 border border-blue-700/70 text-blue-300 font-mono font-bold text-[11px]">
                            λ → SKI
                        </span>
                        <span className="font-bold text-gray-200 text-xs">Compile Lambda to Combinators</span>
                    </div>

                    {/* Lambda insertion helpers */}
                    <div className="flex flex-wrap items-center gap-1">
                        <button
                            type="button"
                            onClick={() => insertIntoLambdaEditor('\\')}
                            className={`${smallBtn} font-mono font-bold`}
                            title="Insert lambda binder (\\)"
                        >
                            λ
                        </button>
                        {LAMBDA_PRESETS.map(p => (
                            <button
                                key={p.label}
                                type="button"
                                onClick={() => insertIntoLambdaEditor(p.val, p.label === 'Flip')}
                                className={`${smallBtn} font-mono`}
                                title={p.title}
                            >
                                {p.label}
                            </button>
                        ))}
                    </div>
                </div>

                <textarea
                    ref={lambdaTextareaRef}
                    value={source.lambdaInput}
                    onChange={e => updateSource(sourceId, { lambdaInput: e.currentTarget.value })}
                    placeholder="Enter closed λ-expression (e.g. \x.\y.y x, λf.λx.f (f x), (\x. x + x) 5)..."
                    className="w-full bg-[#141414] border border-[#444] text-[#d4d4d4] p-2 font-mono text-sm resize-y min-h-[54px] focus:outline-none focus:border-blue-500 rounded"
                    spellcheck={false}
                    rows={2}
                />

                {source.lambdaConversion?.error && (
                    <div className="text-red-300 font-mono bg-red-950/30 p-2 rounded border border-red-800/80 text-xs">
                        {source.lambdaConversion.error}
                    </div>
                )}

                <div className="grid grid-cols-1 @xl:grid-cols-2 gap-2.5">
                    <AlgorithmCard
                        title="Kiselyov (§4.1)"
                        basisTag="SKIBC"
                        subtitle="Semantic eta-optimized (lazy K & I, no free-var scan)"
                        variant={source.lambdaConversion?.kiselyov ?? null}
                        comparisonBadge={kisStats && naiveStats && kisStats.leaf_count < naiveStats.leaf_count ? 'Compact' : null}
                        comparisonTone="good"
                        onLoadToWorksheet={ski => loadSkiIntoWorksheet(sourceId, ski)}
                    />
                    <AlgorithmCard
                        title="Naive (3-Rule)"
                        basisTag="SKI"
                        subtitle="Classic exponential bracket abstraction ([x]e)"
                        variant={source.lambdaConversion?.naive ?? null}
                        comparisonBadge={blowupBadge}
                        comparisonTone="warn"
                        onLoadToWorksheet={ski => loadSkiIntoWorksheet(sourceId, ski)}
                    />
                </div>
            </section>

            {/* ==================== BRIDGE DIVIDER ==================== */}
            <div className="flex items-center gap-2 select-none">
                <div className="h-px flex-1 bg-[#333]" />
                <span className="text-[10px] uppercase tracking-wider text-gray-500 font-mono flex items-center gap-1">
                    <Codicon name="arrow-swap" className="text-gray-500" />
                    Worksheet Bridge
                </span>
                <div className="h-px flex-1 bg-[#333]" />
            </div>

            {/* ==================== BOTTOM BRIDGE: SKI -> LAMBDA ==================== */}
            <section className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-purple-950/70 border border-purple-700/70 text-purple-300 font-mono font-bold text-[11px]">
                            SKI → λ
                        </span>
                        <span className="font-bold text-gray-200 text-xs">Decompile Worksheet SKI</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        {/* Toggle between Worksheet input vs currently selected reduction step */}
                        <div className="flex items-center bg-[#252526] border border-[#444] rounded overflow-hidden h-[24px] text-[11px]">
                            <button
                                type="button"
                                onClick={() => updateSource(sourceId, { skiConvertSource: 'input' })}
                                className={`px-2 h-full cursor-pointer transition-colors ${
                                    source.skiConvertSource !== 'step'
                                        ? 'bg-[#094771] text-white font-medium'
                                        : 'text-gray-400 hover:text-white'
                                }`}
                                title="Decompile the Worksheet's raw SKI input"
                            >
                                Input
                            </button>
                            <button
                                type="button"
                                disabled={!source.reductionSteps.length}
                                onClick={() => updateSource(sourceId, { skiConvertSource: 'step' })}
                                className={`px-2 h-full cursor-pointer transition-colors border-l border-[#444] disabled:opacity-40 disabled:cursor-not-allowed ${
                                    source.skiConvertSource === 'step'
                                        ? 'bg-[#094771] text-white font-medium'
                                        : 'text-gray-400 hover:text-white'
                                }`}
                                title="Decompile the currently selected reduction step in the Worksheet"
                            >
                                Step {(activeStepIndex + 1).toString().padStart(2, '0')}
                            </button>
                        </div>

                        <button
                            type="button"
                            disabled={!decompiledLambda}
                            onClick={handleCopyLambda}
                            className={smallBtn}
                            title="Copy decompiled λ-expression"
                        >
                            <Codicon name={copiedLambda ? 'check' : 'copy'} className={copiedLambda ? 'text-emerald-400' : 'text-gray-400'} />
                        </button>

                        <button
                            type="button"
                            disabled={!decompiledLambda}
                            onClick={handleSendToLambdaInput}
                            className={`${smallBtn} ${
                                sentToLambda
                                    ? 'bg-emerald-900/60 border-emerald-600 text-emerald-200'
                                    : 'hover:bg-[#094771] hover:border-blue-500'
                            }`}
                            title="Copy this λ-expression up into the λ → SKI compiler input"
                        >
                            <Codicon name={sentToLambda ? 'check' : 'arrow-up'} className="text-xs" />
                            <span>{sentToLambda ? 'Copied Up' : 'To λ Input'}</span>
                        </button>
                    </div>
                </div>

                {source.skiConvertSource === 'step' && activeStepExpression && (
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-gray-400 bg-[#252526] border border-[#333] px-2 py-1 rounded truncate">
                        <span className="text-gray-500 shrink-0">
                            Step {(activeStepIndex + 1).toString().padStart(2, '0')}:
                        </span>
                        <span className="text-gray-200 truncate">{activeStepExpression}</span>
                    </div>
                )}

                <div className="flex flex-col bg-[#252526] border border-[#3c3c3c] rounded p-2.5 gap-2">
                    <div className="text-[11px] text-gray-400 font-medium">Alpha-renamed λ-expression</div>
                    {skiError ? (
                        <div className="bg-red-950/30 border border-red-800/80 text-red-300 rounded p-2 font-mono text-xs break-words">
                            {skiError}
                        </div>
                    ) : (
                        <div className="bg-[#1a1a1a] border border-[#333] rounded p-2 font-mono text-xs text-gray-200 break-all max-h-32 overflow-y-auto min-h-[36px]">
                            {decompiledLambda || (
                                <span className="text-gray-600 italic">Waiting for SKI expression in Worksheet...</span>
                            )}
                        </div>
                    )}

                    <div className="text-[10px] uppercase tracking-wider text-gray-500 font-bold pt-1 select-none">
                        Worksheet SKI AST Metadata
                    </div>
                    <StatsFooter stats={skiStats} includeZero />
                </div>
            </section>
        </div>
    );
};
