import { useEffect, useRef, useMemo, useState, useLayoutEffect } from 'preact/hooks';
import cytoscape from 'cytoscape';
import { useStore } from '../store';
import { cytoStylesheet, exportCytoscapeSvg } from '../graphUtils';
import { RenderStepTokens } from './WorksheetPanel';
import { Codicon } from '../components/Codicon';

type ExpansionMode = 'none' | 'normal' | 'all';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const EXPANSION_MODES: Array<[ExpansionMode, string]> = [
    ['none', 'Selected Only'],
    ['normal', 'Expand Active Paths'],
    ['all', 'Expand All Nodes'],
];

function collectPathNodes(ss: any, flag: 'is_normal_order' | 'is_applicative_order') {
    const set = new Set<number>();
    if (!ss?.edges) return set;
    for (const e of ss.edges) {
        if (e[flag]) { set.add(e.from); set.add(e.to); }
    }
    if (ss.nodes?.length) set.add(0);
    return set;
}

function pathColors(norm: boolean, app: boolean) {
    if (norm && app) return { main: '#a855f7', border: '#7e22ce' };
    if (norm) return { main: '#ef4444', border: '#b91c1c' };
    if (app) return { main: '#3b82f6', border: '#1d4ed8' };
    return null;
}

function computeSpacing(ss: any, mode: ExpansionMode) {
    if (!ss?.nodes?.length) return { nodeSep: 48, edgeSep: 20, rankSep: 44 };

    const adj = new Map<number, number[]>();
    for (const e of ss.edges) {
        const list = adj.get(e.from) || [];
        list.push(e.to);
        adj.set(e.from, list);
    }

    const rankCounts = new Map<number, number>();
    const seen = new Set<number>([0]);
    const queue: Array<[number, number]> = [[0, 0]];
    while (queue.length) {
        const [u, d] = queue.shift()!;
        rankCounts.set(d, (rankCounts.get(d) || 0) + 1);
        for (const v of adj.get(u) || []) {
            if (!seen.has(v)) { seen.add(v); queue.push([v, d + 1]); }
        }
    }

    const numRanks = Math.max(1, rankCounts.size);
    const maxWidth = Math.max(1, ...rankCounts.values());
    const avgW = ss.nodes.reduce((s: number, n: any) => s + Math.max(40, (n.expression?.length || 1) * 9.5 + 20), 0) / ss.nodes.length;

    const estW0 = mode === 'all' ? avgW : mode === 'normal' ? avgW * 0.4 + 7.2 : 14;
    const estH0 = mode === 'none' ? 14 : 30;
    const [minN, maxN] = mode === 'none' ? [28, 110] : [36, 130];
    const [minR, maxR] = mode === 'none' ? [26, 82] : [38, 96];

    let nodeSep = mode === 'none' ? 44 : Math.round(clamp(36 + avgW * 0.08, 36, 64));
    let rankSep = mode === 'none' ? 38 : 48;

    const estW = maxWidth * estW0 + (maxWidth - 1) * nodeSep;
    const estH = numRanks * estH0 + (numRanks - 1) * rankSep;

    if (estH > estW && maxWidth > 1) {
        rankSep = minR;
        const targetH = numRanks * estH0 + (numRanks - 1) * rankSep;
        nodeSep = Math.round(clamp((targetH - maxWidth * estW0) / (maxWidth - 1), minN, maxN));
    } else if (estW > estH && numRanks > 1) {
        nodeSep = Math.round(clamp(minN + (mode === 'none' ? 4 : 8), minN, maxN));
        const targetW = maxWidth * estW0 + (maxWidth - 1) * nodeSep;
        rankSep = Math.round(clamp((targetW - numRanks * estH0) / (numRanks - 1), minR, maxR));
    }

    return { nodeSep, edgeSep: mode === 'none' ? 18 : 24, rankSep };
}

function buildGraphElements(
    ss: any,
    selectedId: number,
    mode: ExpansionMode,
    showNormal: boolean,
    showApplicative: boolean,
    normalIds: Set<number>,
    appIds: Set<number>,
    highlight: boolean
) {
    if (!ss) return [];

    const nodes = ss.nodes.map((n: any) => {
        const selected = n.id === selectedId;
        const onNormal = showNormal && normalIds.has(n.id);
        const onApp = showApplicative && appIds.has(n.id);
        const pc = pathColors(onNormal, onApp);
        const expanded = mode === 'all' || (mode === 'normal' && Boolean(pc)) || selected;

        let bgColor = pc ? pc.main : '#444';
        let borderColor = pc ? pc.border : '#666';
        let borderWidth = 2;
        let opacity = 1;
        let textColor = '#e5e7eb';

        if (selected && highlight) {
            bgColor = borderColor = textColor = 'rgba(0,0,0,0)';
            borderWidth = opacity = 0;
        } else if (selected) {
            bgColor = '#1e1e1e'; borderColor = '#3b82f6'; borderWidth = 2.5;
        } else if (expanded) {
            bgColor = '#1e1e1e';
            borderColor = pc ? pc.main : '#555';
            borderWidth = pc ? 2.5 : 1.5;
        }

        return {
            group: 'nodes',
            data: {
                id: `n${n.id}`,
                label: expanded ? ` ${n.expression} ` : '',
                bgColor, borderColor, borderWidth, textColor, opacity,
                nodeShape: expanded ? 'round-rectangle' : 'ellipse',
                width: expanded ? `${Math.max(40, n.expression.length * 9.5 + 20)}px` : '12px',
                height: expanded ? '30px' : '12px',
                padding: expanded ? '6px' : '0px',
            },
        };
    });

    const byFrom = new Map<number, Array<{ edge: any; i: number }>>();
    ss.edges.forEach((edge: any, i: number) => {
        const list = byFrom.get(edge.from) || [];
        list.push({ edge, i });
        byFrom.set(edge.from, list);
    });

    const edges: any[] = [];
    byFrom.forEach(group => {
        for (const { edge, i } of group.slice().reverse()) {
            edges.push({
                group: 'edges',
                data: {
                    id: `e${i}`,
                    source: `n${edge.from}`,
                    target: `n${edge.to}`,
                    isNormalOrder: edge.is_normal_order,
                    isApplicativeOrder: edge.is_applicative_order,
                    toId: edge.to,
                },
            });
        }
    });

    return [...nodes, ...edges];
}

function getDisplayTokens(ss: any, selectedId: number, activeEdgeId: string | null, highlight: boolean) {
    if (!ss) return { displayTokens: null, activeTargetId: null };
    const outgoing = ss.edges.filter((e: any) => e.from === selectedId);
    if (!highlight || !outgoing.length) {
        const node = ss.nodes.find((n: any) => n.id === selectedId);
        return { displayTokens: [{ text: node?.expression || '', style: 'Normal', edgeId: null }], activeTargetId: null };
    }

    const idleTokens = outgoing[0].transition_tokens.map((t: any, i: number) => {
        const headEdge = outgoing.find((e: any) => {
            const s = e.transition_tokens[i].style;
            return typeof s === 'object' && 'RedexHead' in s;
        });
        return { ...t, style: headEdge ? headEdge.transition_tokens[i].style : 'Normal', edgeId: headEdge ? headEdge.to : null };
    });

    if (activeEdgeId) {
        const edge = ss.edges[parseInt(activeEdgeId.slice(1), 10)];
        if (edge && edge.from === selectedId) {
            const tokens = edge.transition_tokens.map((t: any, i: number) =>
                typeof t.style === 'object'
                    ? { ...t, edgeId: edge.to }
                    : { ...t, style: 'Normal', edgeId: idleTokens[i]?.edgeId ?? null }
            );
            return { displayTokens: tokens, activeTargetId: edge.to as number };
        }
    }

    return { displayTokens: idleTokens, activeTargetId: null };
}

export const PathsGraphPanel = ({ sourceId, panelId: initialPanelId }: { sourceId: number; panelId?: string }) => {
    const source = useStore(s => s.sources[sourceId]);
    const [panelId] = useState(() => initialPanelId || Math.random().toString(36).slice(2));
    const isFocused = useStore(s => s.globalActiveGraph === panelId);
    const selectedNodeId = source?.selectedNodeId ?? 0;
    const setSelectedNodeId = (id: number) => useStore.getState().updateSource(sourceId, { selectedNodeId: id });

    const [hoveredOverlayEdge, setHoveredOverlayEdge] = useState<string | null>(null);
    const [hoveredCytoEdge, setHoveredCytoEdge] = useState<string | null>(null);
    const [showNormalOrder, setShowNormalOrder] = useState(true);
    const [showApplicativeOrder, setShowApplicativeOrder] = useState(true);
    const [enableHighlighting, setEnableHighlighting] = useState(true);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [expansionMode, setExpansionMode] = useState<ExpansionMode>('none');
    const [zoom, setZoom] = useState(1);
    const [nodePos, setNodePos] = useState({ x: -1000, y: -1000 });

    const maxNodes = source?.stateSpaceMaxNodes ?? 150;
    const maxDepth = source?.stateSpaceMaxDepth ?? 50;
    const [draftNodes, setDraftNodes] = useState(String(maxNodes));
    const [draftDepth, setDraftDepth] = useState(String(maxDepth));
    useEffect(() => setDraftNodes(String(maxNodes)), [maxNodes]);
    useEffect(() => setDraftDepth(String(maxDepth)), [maxDepth]);

    const cyRef = useRef<cytoscape.Core | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const boxRef = useRef<HTMLDivElement>(null);
    const headRef = useRef<HTMLElement>(null);
    const idleWidthRef = useRef(0);
    const idleHeadsRef = useRef<Map<number, number>>(new Map());
    const lastStateRef = useRef<any>(null);
    const lastModeRef = useRef<ExpansionMode>('none');
    const settingsRef = useRef<HTMLDivElement>(null);

    const activeEdgeId = hoveredOverlayEdge || hoveredCytoEdge;

    useEffect(() => { useStore.getState().setActiveGraphForSource(sourceId, panelId); }, [panelId, sourceId]);

    useEffect(() => {
        if (!settingsOpen) return;
        const onDown = (e: MouseEvent) => {
            if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) setSettingsOpen(false);
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSettingsOpen(false); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
    }, [settingsOpen]);

    const syncOverlay = () => {
        const cy = cyRef.current;
        if (!cy) return;
        const id = useStore.getState().sources[sourceId]?.selectedNodeId ?? 0;
        const node = cy.getElementById(`n${id}`);
        if (node.length) {
            const p = node.renderedPosition();
            setNodePos({ x: p.x, y: p.y });
        }
        setZoom(cy.zoom());
    };

    const focusRoot = (cy: cytoscape.Core, level: number) => {
        const root = cy.getElementById('n0');
        if (!root.length) { cy.fit(undefined, 50); syncOverlay(); return; }
        cy.zoom(level);
        const rp = root.position();
        cy.pan({ x: cy.width() / 2 - rp.x * level, y: Math.min(100, cy.height() * 0.15) - rp.y * level });
        syncOverlay();
    };

    const applyInitialViewport = (cy: cytoscape.Core) => {
        cy.fit(undefined, 40);
        const z = cy.zoom();
        if (z < 0.45) focusRoot(cy, clamp(z * 1.6, 0.6, 0.85));
        else if (z > 1.15) { cy.zoom(1.15); cy.center(); syncOverlay(); }
        else syncOverlay();
    };

    const zoomTo = (level: number) => {
        const cy = cyRef.current;
        if (!cy) return;
        cy.zoom({ level: clamp(level, 0.05, 4.0), renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
        syncOverlay();
    };

    const applyLimits = () => {
        const nodes = clamp(parseInt(draftNodes, 10) || 150, 10, 2000);
        const depth = clamp(parseInt(draftDepth, 10) || 50, 5, 500);
        setDraftNodes(String(nodes));
        setDraftDepth(String(depth));
        useStore.getState().updateSource(sourceId, { stateSpaceMaxNodes: nodes, stateSpaceMaxDepth: depth });
        if (source?.stateSpace) useStore.getState().generateStateSpace(sourceId);
    };

    const normalOrderIds = useMemo(() => collectPathNodes(source?.stateSpace, 'is_normal_order'), [source?.stateSpace]);
    const applicativeOrderIds = useMemo(() => collectPathNodes(source?.stateSpace, 'is_applicative_order'), [source?.stateSpace]);

    const elements = useMemo(
        () => buildGraphElements(
            source?.stateSpace, selectedNodeId, expansionMode,
            showNormalOrder, showApplicativeOrder, normalOrderIds, applicativeOrderIds, enableHighlighting
        ),
        [source?.stateSpace, selectedNodeId, expansionMode, showNormalOrder, showApplicativeOrder, normalOrderIds, applicativeOrderIds, enableHighlighting]
    );

    const spacing = useMemo(() => computeSpacing(source?.stateSpace, expansionMode), [source?.stateSpace, expansionMode]);

    const stylesheet = useMemo(() => ([
        ...cytoStylesheet,
        {
            selector: 'node',
            style: {
                width: 'data(width)', height: 'data(height)', label: 'data(label)', color: 'data(textColor)',
                'background-color': 'data(bgColor)', 'border-color': 'data(borderColor)',
                'border-width': 'data(borderWidth)' as any, opacity: 'data(opacity)' as any, padding: 'data(padding)' as any,
                'font-family': 'monospace', 'font-size': '15px', 'text-valign': 'center', 'text-halign': 'center',
                shape: 'data(nodeShape)' as any,
            },
        },
        {
            selector: 'edge',
            style: {
                width: (ele: any) =>
                    ((showNormalOrder && ele.data('isNormalOrder')) || (showApplicativeOrder && ele.data('isApplicativeOrder'))) ? 3 : 2,
                'curve-style': 'bezier', 'arrow-scale': 1.2,
            },
        },
    ] as cytoscape.StylesheetStyle[]), [showNormalOrder, showApplicativeOrder]);

    useEffect(() => {
        if (!containerRef.current) return;
        const cy = cytoscape({
            container: containerRef.current,
            style: stylesheet,
            elements: [],
            minZoom: 0.05,
            maxZoom: 4.0,
            wheelSensitivity: 3.0,
            autoungrabify: true,
        });
        cyRef.current = cy;

        cy.on('pan zoom position', syncOverlay);
        cy.on('mouseover', 'edge', e => setHoveredCytoEdge(e.target.id()));
        cy.on('mouseout', 'edge', () => setHoveredCytoEdge(null));
        cy.on('tap', 'edge', e => setSelectedNodeId(e.target.data('toId')));
        cy.on('tap', 'node', e => setSelectedNodeId(parseInt(e.target.id().slice(1), 10)));

        let inited = false;
        const obs = new ResizeObserver(([entry]) => {
            if (!cyRef.current) return;
            cyRef.current.resize();
            if (!inited && entry.contentRect.width > 0 && entry.contentRect.height > 0) {
                inited = true;
                applyInitialViewport(cyRef.current);
            } else {
                syncOverlay();
            }
        });
        obs.observe(containerRef.current);
        return () => { obs.disconnect(); cy.destroy(); cyRef.current = null; };
    }, []);

    useEffect(() => { cyRef.current?.style(stylesheet); }, [stylesheet]);

    useEffect(() => {
        const cy = cyRef.current;
        if (!cy || !elements.length) return;
        const resetView = lastStateRef.current !== source?.stateSpace || lastModeRef.current !== expansionMode;
        lastStateRef.current = source?.stateSpace;
        lastModeRef.current = expansionMode;

        const prevZoom = cy.zoom();
        const prevPan = { ...cy.pan() };
        cy.elements().remove();
        cy.add(elements);

        cy.layout({
            name: 'dagre', rankDir: 'TB', ranker: 'tight-tree',
            ...spacing, animate: false,
            stop: () => {
                if (resetView) applyInitialViewport(cy);
                else { cy.viewport({ zoom: prevZoom, pan: prevPan }); syncOverlay(); }
            },
        } as any).run();
    }, [elements, spacing]);

    useEffect(() => {
        cyRef.current?.edges().forEach(edge => {
            const norm = showNormalOrder && edge.data('isNormalOrder');
            const app = showApplicativeOrder && edge.data('isApplicativeOrder');
            const pc = pathColors(norm, app);
            const hov = activeEdgeId !== null && edge.id() === activeEdgeId;
            edge.style('line-color', hov ? '#22c55e' : pc ? pc.main : '#555');
            edge.style('target-arrow-color', hov ? '#22c55e' : pc ? pc.main : '#777');
        });
    }, [activeEdgeId, showNormalOrder, showApplicativeOrder, elements]);

    const { displayTokens, activeTargetId } = useMemo(
        () => getDisplayTokens(source?.stateSpace, selectedNodeId, activeEdgeId, enableHighlighting),
        [source?.stateSpace, selectedNodeId, activeEdgeId, enableHighlighting]
    );

    useLayoutEffect(() => {
        const box = boxRef.current;
        if (!box) return;
        const w = box.offsetWidth;
        if (activeTargetId === null) {
            idleWidthRef.current = w;
            const heads = new Map<number, number>();
            box.querySelectorAll<HTMLElement>('[data-edge-id]').forEach(el => {
                const id = parseInt(el.getAttribute('data-edge-id') || '', 10);
                if (!isNaN(id)) heads.set(id, el.offsetLeft);
            });
            idleHeadsRef.current = heads;
            box.style.left = `${nodePos.x - w / 2}px`;
        } else if (headRef.current && idleHeadsRef.current.has(activeTargetId)) {
            const idleW = idleWidthRef.current || w;
            const dx = ((idleHeadsRef.current.get(activeTargetId)! - idleW / 2) - (headRef.current.offsetLeft - w / 2)) * zoom;
            box.style.left = `${nodePos.x - w / 2 + dx}px`;
        } else {
            box.style.left = `${nodePos.x - w / 2}px`;
        }
    });

    const handleTokenHover = (toId: number | null) => {
        if (toId === null) return setHoveredOverlayEdge(null);
        const idx = source?.stateSpace?.edges.findIndex((e: any) => e.from === selectedNodeId && e.to === toId) ?? -1;
        if (idx !== -1) setHoveredOverlayEdge(`e${idx}`);
    };

    if (!source) return <div className="p-2 text-red-400 text-base">Source deleted.</div>;

    const safeName = (source.skiInput || 'graph').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30);

    return (
        <div
            className="flex flex-col h-full w-full bg-[#1e1e1e]"
            onMouseDown={() => useStore.getState().setActiveGraphForSource(sourceId, panelId)}
        >
            <div className={`@container flex items-center justify-between p-2 border-b shrink-0 transition-colors ${isFocused ? 'border-blue-500 bg-[#2d2d2d]' : 'border-[#333] bg-[#252526]'}`}>
                <button
                    onClick={() => useStore.getState().generateStateSpace(sourceId)}
                    disabled={source.isGeneratingStateSpace}
                    className={`bg-[#333] hover:bg-[#444] border border-[#555] px-3 h-[30px] rounded text-white text-sm font-medium flex items-center gap-1.5 ${source.isGeneratingStateSpace ? 'opacity-70 cursor-wait' : 'cursor-pointer'}`}
                >
                    <Codicon name="type-hierarchy" className="text-gray-400 shrink-0" />
                    <span className="hidden @md:inline whitespace-nowrap">
                        {source.isGeneratingStateSpace ? 'Generating...' : 'Generate Graph'}
                    </span>
                </button>

                <div className="relative" ref={settingsRef}>
                    <button
                        onClick={() => setSettingsOpen(o => !o)}
                        className="bg-[#333] hover:bg-[#444] border border-[#555] px-3 h-[30px] rounded text-white text-sm font-medium cursor-pointer flex items-center gap-1.5"
                    >
                        <Codicon name="settings-gear" className="text-gray-400 shrink-0" />
                        <span className="hidden @md:inline whitespace-nowrap">Settings</span>
                    </button>

                    {settingsOpen && (
                        <div className="absolute top-full right-0 mt-1 bg-[#252526] border border-[#444] rounded shadow-xl z-50 p-3 min-w-[220px] flex flex-col gap-2.5 text-sm text-gray-300">
                            <label className="flex items-center gap-2 cursor-pointer hover:text-white select-none">
                                <input type="checkbox" checked={showNormalOrder} onChange={e => setShowNormalOrder(e.currentTarget.checked)} className="cursor-pointer" />
                                Normal Order Path
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer hover:text-white select-none">
                                <input type="checkbox" checked={showApplicativeOrder} onChange={e => setShowApplicativeOrder(e.currentTarget.checked)} className="cursor-pointer" />
                                Applicative Order Path
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer hover:text-white select-none">
                                <input type="checkbox" checked={enableHighlighting} onChange={e => setEnableHighlighting(e.currentTarget.checked)} className="cursor-pointer" />
                                Redex Highlighting
                            </label>

                            <div className="h-px bg-[#333] my-0.5" />
                            <span className="text-xs text-gray-400">Node Expansion</span>
                            {EXPANSION_MODES.map(([mode, label]) => (
                                <label key={mode} className="flex items-center gap-2 cursor-pointer hover:text-white select-none">
                                    <input type="radio" name={`exp-${panelId}`} checked={expansionMode === mode} onChange={() => setExpansionMode(mode)} className="cursor-pointer" />
                                    {label}
                                </label>
                            ))}

                            <div className="h-px bg-[#333] my-0.5" />
                            <span className="text-xs text-gray-400">Limits</span>
                            <div className="flex items-center justify-between gap-2 text-xs">
                                <span>Max Nodes</span>
                                <input
                                    type="number" min="10" max="2000" step="10" value={draftNodes}
                                    onInput={e => setDraftNodes(e.currentTarget.value)}
                                    onKeyDown={e => { if (e.key === 'Enter') applyLimits(); }}
                                    className="w-20 bg-[#1e1e1e] border border-[#444] rounded px-2 py-1 text-right text-white font-mono outline-none focus:border-blue-500"
                                />
                            </div>
                            <div className="flex items-center justify-between gap-2 text-xs">
                                <span>Max Depth</span>
                                <input
                                    type="number" min="5" max="500" step="5" value={draftDepth}
                                    onInput={e => setDraftDepth(e.currentTarget.value)}
                                    onKeyDown={e => { if (e.key === 'Enter') applyLimits(); }}
                                    className="w-20 bg-[#1e1e1e] border border-[#444] rounded px-2 py-1 text-right text-white font-mono outline-none focus:border-blue-500"
                                />
                            </div>
                            <button
                                onClick={applyLimits}
                                disabled={source.isGeneratingStateSpace}
                                className="w-full bg-[#333] hover:bg-[#444] disabled:opacity-50 border border-[#555] px-2.5 py-1 rounded text-white text-xs cursor-pointer"
                            >
                                {source.stateSpace ? 'Apply & Regenerate' : 'Save Limits'}
                            </button>

                            <div className="h-px bg-[#333] my-0.5" />
                            <button
                                onClick={() => exportCytoscapeSvg(cyRef.current, `state-space-${safeName}.svg`)}
                                disabled={!source.stateSpace}
                                className="w-full bg-[#333] hover:bg-[#444] disabled:opacity-50 border border-[#555] px-3 py-1.5 rounded text-white text-xs cursor-pointer flex items-center justify-center gap-1.5"
                            >
                                <Codicon name="export" className="text-gray-400 shrink-0" />
                                <span>Export SVG</span>
                            </button>
                        </div>
                    )}
                </div>
            </div>

            <div className="flex-1 w-full relative min-h-[1px] overflow-hidden">
                <div
                    ref={containerRef}
                    className="w-full h-full cursor-grab active:cursor-grabbing"
                    style={{ visibility: source.stateSpace ? 'visible' : 'hidden' }}
                />

                {source.stateSpace?.truncated && (
                    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 text-xs bg-[#252526]/95 border border-[#555] text-gray-300 px-3 py-1.5 rounded shadow select-none whitespace-nowrap">
                        <Codicon name="info" className="text-gray-400" />
                        <span>Graph truncated at {source.stateSpace.nodes?.length ?? maxNodes} nodes</span>
                    </div>
                )}

                {source.stateSpace && (showNormalOrder || showApplicativeOrder) && (
                    <div className="absolute bottom-3 left-3 z-10 flex flex-col gap-1 text-xs font-mono bg-[#1e1e1e]/90 border border-[#333] px-2.5 py-1.5 rounded pointer-events-none select-none">
                        {showNormalOrder && (
                            <div className="flex items-center gap-2">
                                <div className="w-4 h-0.5 bg-[#ef4444]" />
                                <span className="text-gray-400">Normal Order</span>
                            </div>
                        )}
                        {showApplicativeOrder && (
                            <div className="flex items-center gap-2">
                                <div className="w-4 h-0.5 bg-[#3b82f6]" />
                                <span className="text-gray-400">Applicative Order</span>
                            </div>
                        )}
                        {showNormalOrder && showApplicativeOrder && (
                            <div className="flex items-center gap-2">
                                <div className="w-4 h-0.5 bg-[#a855f7]" />
                                <span className="text-gray-400">Both</span>
                            </div>
                        )}
                    </div>
                )}

                {source.stateSpace && (
                    <div className="absolute bottom-3 right-3 z-10 flex items-center bg-[#252526] border border-[#444] rounded shadow overflow-hidden text-gray-300 select-none">
                        <button onClick={() => zoomTo(zoom * 1.3)} className="p-1.5 hover:bg-[#333] hover:text-white cursor-pointer border-r border-[#444]" title="Zoom In">
                            <Codicon name="zoom-in" className="text-sm block" />
                        </button>
                        <button onClick={() => zoomTo(1.0)} className="px-2 py-1 text-xs font-mono text-gray-400 hover:text-white hover:bg-[#333] cursor-pointer border-r border-[#444] min-w-[44px]" title="Reset Zoom">
                            {Math.round(zoom * 100)}%
                        </button>
                        <button onClick={() => zoomTo(zoom / 1.3)} className="p-1.5 hover:bg-[#333] hover:text-white cursor-pointer border-r border-[#444]" title="Zoom Out">
                            <Codicon name="zoom-out" className="text-sm block" />
                        </button>
                        <button onClick={() => { cyRef.current?.fit(undefined, 50); syncOverlay(); }} className="p-1.5 hover:bg-[#333] hover:text-white cursor-pointer border-r border-[#444]" title="Fit Graph">
                            <Codicon name="screen-full" className="text-sm block" />
                        </button>
                        <button onClick={() => cyRef.current && focusRoot(cyRef.current, 0.75)} className="p-1.5 hover:bg-[#333] hover:text-white cursor-pointer" title="Focus Root">
                            <Codicon name="target" className="text-sm block" />
                        </button>
                    </div>
                )}

                {!source.stateSpace && (
                    <div className="absolute inset-0 flex items-center justify-center flex-col text-gray-500 p-8 text-center pointer-events-none gap-2">
                        <div className="text-sm">
                            {source.isGeneratingStateSpace ? 'Generating state space...' : 'Click Generate Graph to build the state space.'}
                        </div>
                        {source.error && <div className="text-red-400 text-xs break-all max-w-md">{source.error}</div>}
                    </div>
                )}

                {source.stateSpace && enableHighlighting && nodePos.x > -500 && displayTokens && (
                    <div
                        ref={boxRef}
                        onMouseLeave={() => handleTokenHover(null)}
                        className="absolute z-10 pointer-events-auto font-mono flex items-center bg-[#1e1e1e] border border-blue-500 rounded px-2.5 h-[42px] text-white text-[15px] shadow-2xl whitespace-nowrap gap-x-[2px]"
                        style={{
                            top: nodePos.y,
                            transform: `translateY(-50%) scale(${zoom})`,
                            transformOrigin: 'center center',
                        }}
                    >
                        <RenderStepTokens
                            stepTokens={displayTokens}
                            activeTargetId={activeTargetId}
                            headRef={headRef}
                            isHoverable={true}
                            onTokenHover={handleTokenHover}
                            onTokenClick={id => { if (id !== null) setSelectedNodeId(id); }}
                        />
                    </div>
                )}
            </div>
        </div>
    );
};
