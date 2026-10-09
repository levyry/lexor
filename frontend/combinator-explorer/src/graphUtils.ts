import cytoscape from 'cytoscape';
import dagre from 'cytoscape-dagre';
import cytoscapeSvg from 'cytoscape-svg';

cytoscape.use(dagre);
cytoscape.use(cytoscapeSvg);

const REDEX_COLORS: Record<string, { head: string; body: string; border: string }> = {
    S: { head: '#963232', body: '#321414', border: '#ff6464' },
    K: { head: '#326496', body: '#14283c', border: '#6496ff' },
    I: { head: '#329632', body: '#143c14', border: '#64ff64' },
    B: { head: '#966432', body: '#3c2814', border: '#ffb464' },
    C: { head: '#963296', body: '#3c143c', border: '#ff64ff' },
};

const OP_COLOR = { head: '#0e7490', body: '#164e63', border: '#22d3ee' };
const NUM_COLOR = { head: '#92400e', body: '#451a03', border: '#f59e0b' };
const DEFAULT_COLOR = { head: '#3c3c3c', body: '#2d2d2d', border: '#555555' };
const OPS = new Set(['+', '-', '*', '/', '^', '==', '<', '>']);

export const getRedexColors = (label: string) => {
    if (REDEX_COLORS[label]) return REDEX_COLORS[label];
    if (OPS.has(label)) return OP_COLOR;
    if (/^-?\d+$/.test(label)) return NUM_COLOR;
    return DEFAULT_COLOR;
};

export const groupStepTokens = (stepTokens: any[]) => {
    const chunks: any[] = [];
    let currentIndex = 0;
    for (const t of stepTokens) {
        const key = typeof t.style === 'object'
            ? ('RedexHead' in t.style ? `H-${t.style.RedexHead}-${t.edgeId ?? ''}` : `B-${JSON.stringify(t.style.RedexBody)}`)
            : (t.edgeId ? `Normal-${t.edgeId}` : 'Normal');
        const last = chunks[chunks.length - 1];
        if (last && last.key === key) {
            last.tokens.push(t);
        } else {
            chunks.push({ key, style: t.style, tokens: [t], startIndex: currentIndex });
        }
        currentIndex += t.text?.length || 1;
    }
    return chunks;
};

export const buildCytoscapeElements = (apiNodes: any[]) => apiNodes.flatMap(node => {
    const isApp = node.kind === 'App';
    const raw = node.kind?.Prim ?? node.kind;
    let label = '@';
    let isOp = false;

    if (!isApp && raw && typeof raw === 'object') {
        if ('Comb' in raw) label = String(raw.Comb);
        else if ('Num' in raw) label = String(raw.Num);
        else if ('Op' in raw) { label = String(raw.Op); isOp = true; }
    }

    const colors = isApp ? DEFAULT_COLOR : getRedexColors(label);
    const shape = isApp ? 'ellipse' : (isOp ? 'diamond' : 'round-rectangle');

    return [
        {
            data: {
                id: String(node.id),
                label,
                bgColor: colors.head,
                borderColor: colors.border,
                nodeShape: shape,
            }
        },
        ...[...node.children].reverse().map((childId: number, revIdx: number) => {
            const origIdx = node.children.length - 1 - revIdx;
            return {
                data: {
                    id: `${node.id}->${childId}-${origIdx}`,
                    source: String(node.id),
                    target: String(childId),
                }
            };
        })
    ];
});

export function exportCytoscapeSvg(cy: cytoscape.Core | null, filename: string) {
    if (!cy) return;
    try {
        const svgContent = (cy as any).svg({ full: true, bg: '#1e1e1e' });
        const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = filename;
        link.href = url;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    } catch (err) {
        console.error('Failed to export SVG:', err);
    }
}

export const cytoStylesheet: cytoscape.StylesheetStyle[] = [
    {
        selector: 'node',
        style: {
            label: 'data(label)',
            'background-color': 'data(bgColor)',
            'border-width': 2,
            'border-color': 'data(borderColor)',
            color: '#ffffff',
            'text-valign': 'center',
            'text-halign': 'center',
            'font-family': 'monospace',
            'font-size': '12px',
            'font-weight': 'bold',
            shape: 'data(nodeShape)' as any,
            width: '34px',
            height: '34px',
        }
    },
    {
        selector: 'edge',
        style: {
            width: 2,
            'line-color': '#555',
            'target-arrow-color': '#777',
            'target-arrow-shape': 'triangle',
            'arrow-scale': 1.0,
            'curve-style': 'bezier',
            'control-point-step-size': 28,
            opacity: 0.85,
        }
    }
];
