import { useEffect, useRef, useState } from 'preact/hooks';
import { ComponentContainer, GoldenLayout } from 'golden-layout';
import { useStore } from '../store';
import { getRedexColors, groupStepTokens } from '../graphUtils';
import { openPanelRight } from '../utils/layoutUtils';
import { Codicon } from '../components/Codicon';

export const RenderStepTokens = ({
    stepTokens,
    onTokenHover,
    onTokenClick,
    isHoverable,
    activeTargetId,
    headRef,
}: {
    stepTokens: any[];
    onTokenHover?: (edgeId: number | null) => void;
    onTokenClick?: (edgeId: number | null) => void;
    isHoverable?: boolean;
    activeTargetId?: number | null;
    headRef?: any;
}) => (
    <>
        {groupStepTokens(stepTokens).map((c) => {
            const text = c.tokens.map((t: any) => t.text).join('');
            const isStyled = typeof c.style === 'object';
            const isHead = isStyled && 'RedexHead' in c.style;
            const colors = isStyled ? getRedexColors(isHead ? c.style.RedexHead : c.style.RedexBody[0]) : null;
            const edgeId = c.tokens[0]?.edgeId ?? null;
            const isTargetHead = isHead && activeTargetId != null && edgeId === activeTargetId;

            return (
                <span
                    key={c.startIndex}
                    ref={isTargetHead ? headRef : null}
                    data-edge-id={isHead && edgeId != null ? edgeId : undefined}
                    data-active-head={isTargetHead ? 'true' : undefined}
                    style={{
                        display: 'inline-block',
                        backgroundColor: colors ? (isHead ? colors.head : colors.body) : 'transparent',
                        color: colors && isHead ? 'white' : '#cccccc',
                        border: `1px solid ${colors ? colors.border : 'transparent'}`,
                        padding: colors ? '0 4px' : '0',
                        borderRadius: '2px',
                        cursor: isHoverable && (isStyled || edgeId != null) ? 'pointer' : 'default',
                    }}
                    onMouseEnter={isHoverable && onTokenHover ? () => onTokenHover(edgeId) : undefined}
                    onClick={isHoverable && onTokenClick && edgeId != null ? () => onTokenClick(edgeId) : undefined}
                >
                    {text}
                </span>
            );
        })}
    </>
);

const FONT_SIZES = [12, 14, 16, 18, 20, 22, 24, 26];
const VIEW_ITEMS = [
    ['AstGraph', 'AST Graph'],
    ['PathsGraph', 'State Space Graph'],
    ['Converter', 'Conversion'],
] as const;

const btnCls = 'bg-[#333] hover:bg-[#444] border border-[#555] h-[30px] rounded text-white outline-none focus:border-blue-500 transition-colors cursor-pointer flex items-center justify-center shrink-0';
const menuCls = 'absolute top-full mt-1 bg-[#252526] border border-[#444] rounded shadow-xl z-50';

export const WorksheetPanel = ({ sourceId, layout, container }: { sourceId: number; layout: GoldenLayout; container?: ComponentContainer }) => {
    const source = useStore(s => s.sources[sourceId]);
    const updateSource = useStore(s => s.updateSource);
    const evaluate = useStore(s => s.evaluate);

    const [openMenu, setOpenMenu] = useState<'font' | 'add' | 'settings' | null>(null);
    const toolbarRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!source) return;
        const timer = setTimeout(() => evaluate(sourceId), 500);
        return () => clearTimeout(timer);
    }, [source?.skiInput, source?.skiStrategy, source?.nodeSharing, evaluate, sourceId]);

    useEffect(() => {
        if (source && (source.selectedChainStep ?? 0) >= source.reductionSteps.length) {
            updateSource(sourceId, { selectedChainStep: Math.max(0, source.reductionSteps.length - 1) });
        }
    }, [source?.reductionSteps.length, source?.selectedChainStep, sourceId, updateSource]);

    useEffect(() => {
        if (!openMenu) return;
        const onDown = (e: MouseEvent) => {
            if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) setOpenMenu(null);
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenMenu(null); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [openMenu]);

    if (!source) return <div className="p-2 text-red-400 text-base">Source deleted.</div>;

    const chainStep = Math.min(source.selectedChainStep ?? 0, Math.max(0, source.reductionSteps.length - 1));
    const toggle = (menu: 'font' | 'add' | 'settings') => setOpenMenu(m => (m === menu ? null : menu));

    const addView = (type: string, label: string) => {
        openPanelRight(layout, type, { sourceId, panelId: Math.random().toString(36).slice(2) }, `${label} (Worksheet #${sourceId})`, container);
        setOpenMenu(null);
    };

    return (
        <div className="flex flex-col h-full bg-[#1e1e1e] text-gray-300 text-base">
            <div className="@container flex flex-col shrink-0 border-b border-[#333] p-3 bg-[#252526] gap-3">
                <div ref={toolbarRef} className="flex items-center gap-2 w-full">
                    <div className="relative">
                        <button onClick={() => toggle('font')} className={`${btnCls} px-3`} title="Font Size">
                            <Codicon name="text-size" className="text-gray-400 shrink-0" />
                        </button>
                        {openMenu === 'font' && (
                            <div className={`${menuCls} left-0 py-1 min-w-[70px]`}>
                                {FONT_SIZES.map(sz => (
                                    <div
                                        key={sz}
                                        className={`px-3 py-1.5 hover:bg-[#094771] hover:text-white cursor-pointer ${source.fontSize === sz ? 'text-white font-bold' : 'text-gray-300'}`}
                                        onMouseDown={(e) => { e.preventDefault(); updateSource(sourceId, { fontSize: sz }); setOpenMenu(null); }}
                                    >
                                        {sz}px
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="relative">
                        <button onClick={() => toggle('add')} className={`${btnCls} px-3 gap-1.5`} title="Add a new pane">
                            <Codicon name="add" className="text-gray-400 shrink-0" />
                            <span className="hidden @md:inline whitespace-nowrap">Add new...</span>
                        </button>
                        {openMenu === 'add' && (
                            <div className={`${menuCls} left-0 py-1 min-w-[150px] whitespace-nowrap`}>
                                {VIEW_ITEMS.map(([type, label]) => (
                                    <div
                                        key={type}
                                        className="px-3 py-1.5 hover:bg-[#094771] hover:text-white cursor-pointer text-gray-300"
                                        onMouseDown={(e) => { e.preventDefault(); addView(type, label); }}
                                    >
                                        {label}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="flex-1" />

                    <div className="relative">
                        <button onClick={() => toggle('settings')} className={`${btnCls} px-3 gap-1.5`} title="Settings">
                            <Codicon name="settings-gear" className="text-gray-400 shrink-0" />
                            <span className="hidden @md:inline whitespace-nowrap">Settings</span>
                        </button>
                        {openMenu === 'settings' && (
                            <div className={`${menuCls} right-0 py-3 px-3 min-w-[210px] flex flex-col gap-3`}>
                                <label className="flex items-center gap-2 cursor-pointer hover:text-white text-gray-300 select-none">
                                    <input
                                        type="checkbox"
                                        checked={source.nodeSharing}
                                        onChange={e => updateSource(sourceId, { nodeSharing: e.currentTarget.checked })}
                                        className="cursor-pointer"
                                    />
                                    Share subtrees
                                </label>
                                <button
                                    type="button"
                                    onMouseDown={(e) => {
                                        e.preventDefault();
                                        useStore.getState().desugarSkiInput(sourceId);
                                        setOpenMenu(null);
                                    }}
                                    className="w-full text-center px-3 py-1.5 rounded bg-[#333] hover:bg-[#094771] hover:text-white text-gray-200 text-xs font-medium cursor-pointer border border-[#444]"
                                >
                                    Desugar to SKI
                                </button>
                                <div className="flex flex-col gap-1.5">
                                    <span className="text-xs text-gray-400">Strategy</span>
                                    <select
                                        value={source.skiStrategy}
                                        onChange={e => updateSource(sourceId, { skiStrategy: e.currentTarget.value })}
                                        className="bg-[#2d2d2d] border border-[#444] px-2 h-[30px] rounded text-white outline-none cursor-pointer w-full"
                                    >
                                        <option value="WeakHeadNormalForm">WHNF</option>
                                        <option value="NormalForm">NF</option>
                                    </select>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {source.error && <div className="text-red-400 font-mono bg-red-900/20 p-2 rounded border border-red-900">Error: {source.error}</div>}

                <textarea
                    value={source.skiInput}
                    onChange={e => updateSource(sourceId, { skiInput: e.currentTarget.value })}
                    placeholder="Enter SKI expression (e.g. SKISKI, S(KS)K, (6 * 7) + 15)..."
                    className="w-full bg-[#1e1e1e] border border-[#444] text-[#d4d4d4] p-2 font-mono resize-none focus:outline-none focus:border-blue-500 rounded"
                    style={{ fontSize: `${source.fontSize}px` }}
                    spellcheck={false}
                    rows={2}
                />
            </div>

            <div className="flex-1 overflow-auto p-4 font-mono leading-relaxed" style={{ fontSize: `${source.fontSize}px` }}>
                {!source.reductionSteps.length && <div className="text-gray-500 text-center mt-10">Waiting for input...</div>}
                {source.reductionSteps.map((stepTokens, idx) => (
                    <div
                        key={idx}
                        onClick={() => {
                            updateSource(sourceId, { selectedChainStep: idx });
                            const active = useStore.getState().activeGraphBySource[sourceId];
                            if (active) useStore.getState().setGraphStep(active, idx);
                        }}
                        className={`flex flex-wrap items-center gap-x-[2px] mb-1 p-1 rounded cursor-pointer ${chainStep === idx ? 'bg-[#2a2d2e]' : 'hover:bg-[#2a2d2e]/50'}`}
                    >
                        <span className="text-gray-500 mr-3 select-none w-8 text-right text-base">{String(idx + 1).padStart(2, '0')}.</span>
                        <RenderStepTokens stepTokens={stepTokens} />
                    </div>
                ))}
            </div>
        </div>
    );
};
