import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { desugar_ski_church } from './wasm/lexor_api.js';
import { runWorkerTask } from './workers/workerClient';

export interface Source {
    id: number;
    skiInput: string;
    skiStrategy: string;
    fontSize: number;
    nodeSharing: boolean;
    reductionSteps: any[];
    selectedChainStep: number;
    graphHistory: any[][];
    stateSpace: any | null;
    stateSpaceMaxNodes: number;
    stateSpaceMaxDepth: number;
    selectedNodeId: number;
    error: string | null;
    isGeneratingStateSpace?: boolean;
}

interface AppState {
    sources: Record<number, Source>;
    graphSteps: Record<string, number>;
    setGraphStep: (id: string, step: number) => void;
    lambdaInputs: Record<string, string>;
    setLambdaInput: (panelId: string, input: string) => void;
    activeGraphBySource: Record<number, string>;
    setActiveGraphForSource: (sourceId: number, panelId: string) => void;
    globalActiveGraph: string | null;
    addSource: () => number;
    removeSource: (id: number) => void;
    updateSource: (id: number, patch: Partial<Source>) => void;
    evaluate: (id: number) => Promise<void>;
    desugarSkiInput: (id: number) => void;
    generateStateSpace: (id: number) => Promise<void>;
}

const createDefaultSource = (id: number): Source => ({
    id,
    skiInput: 'SKISKI',
    skiStrategy: 'NormalForm',
    fontSize: 20,
    nodeSharing: true,
    reductionSteps: [],
    selectedChainStep: 0,
    graphHistory: [],
    stateSpace: null,
    stateSpaceMaxNodes: 150,
    stateSpaceMaxDepth: 50,
    selectedNodeId: 0,
    error: null,
    isGeneratingStateSpace: false,
});

// Sequence counters to ignore stale worker responses
const seqs: Record<string, number> = {};
const nextSeq = (key: string) => (seqs[key] = (seqs[key] || 0) + 1);
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const useStore = create<AppState>()(persist((set, get) => ({
    sources: { 1: createDefaultSource(1) },
    graphSteps: {},
    lambdaInputs: {},
    activeGraphBySource: {},
    globalActiveGraph: null,

    setGraphStep: (id, step) => set(s => ({ graphSteps: { ...s.graphSteps, [id]: step } })),
    setLambdaInput: (panelId, input) => set(s => ({ lambdaInputs: { ...s.lambdaInputs, [panelId]: input } })),
    setActiveGraphForSource: (sourceId, panelId) => set(s => ({
        activeGraphBySource: { ...s.activeGraphBySource, [sourceId]: panelId },
        globalActiveGraph: panelId,
    })),

    addSource: () => {
        const { sources } = get();
        const id = Math.max(0, ...Object.keys(sources).map(Number)) + 1;
        set({ sources: { ...sources, [id]: createDefaultSource(id) } });
        return id;
    },
    removeSource: (id) => set(s => {
        const { [id]: _, ...sources } = s.sources;
        return { sources };
    }),
    updateSource: (id, patch) => set(s => {
        const src = s.sources[id];
        if (!src) return s;
        return { sources: { ...s.sources, [id]: { ...src, ...patch } } };
    }),

    desugarSkiInput: (id) => {
        const src = get().sources[id];
        if (!src) return;
        try {
            get().updateSource(id, { skiInput: desugar_ski_church(src.skiInput) });
        } catch (e) {
            console.error('Failed to desugar Church numerals:', e);
        }
    },

    evaluate: async (id) => {
        const src = get().sources[id];
        if (!src) return;
        const seq = nextSeq(`eval-${id}`);
        try {
            const res = await runWorkerTask({
                type: 'Reduction',
                source_id: id,
                strategy: src.skiStrategy,
                wants_steps: true,
                wants_graph: true,
                desugar_church: false,
                share_subtrees: src.nodeSharing ?? true,
                input: src.skiInput,
            });
            if (seqs[`eval-${id}`] !== seq) return;
            if (res.error) {
                get().updateSource(id, { error: res.error });
                return;
            }
            get().updateSource(id, {
                error: null,
                reductionSteps: res.steps || [],
                graphHistory: res.graph_nodes || [],
            });
        } catch (e) {
            if (seqs[`eval-${id}`] === seq) {
                get().updateSource(id, { error: errMsg(e) });
            }
        }
    },

    generateStateSpace: async (id) => {
        const src = get().sources[id];
        if (!src) return;
        get().updateSource(id, { isGeneratingStateSpace: true, error: null });
        try {
            const res = await runWorkerTask({
                type: 'StateSpace',
                source_id: id,
                input: src.skiInput,
                max_nodes: src.stateSpaceMaxNodes ?? 150,
                max_depth: src.stateSpaceMaxDepth ?? 50,
            });
            const err = res.error ?? res.result?.Err;
            if (err) {
                get().updateSource(id, { error: err, isGeneratingStateSpace: false });
                return;
            }
            if (res.result?.Ok) {
                get().updateSource(id, {
                    stateSpace: res.result.Ok,
                    error: null,
                    selectedNodeId: 0,
                    isGeneratingStateSpace: false,
                });
            }
        } catch (e) {
            get().updateSource(id, { error: errMsg(e), isGeneratingStateSpace: false });
        }
    },
}), {
    name: 'lexor-state-storage',
    merge: (persisted: any, current) => {
        if (!persisted?.sources) return current;
        const sources: Record<number, Source> = {};
        for (const [key, saved] of Object.entries(persisted.sources)) {
            const id = Number(key);
            if (!Number.isNaN(id) && saved && typeof saved === 'object') {
                sources[id] = {
                    ...createDefaultSource(id),
                    ...(saved as Partial<Source>),
                    id,
                    graphHistory: [],
                    stateSpace: null,
                    selectedNodeId: 0,
                    error: null,
                    isGeneratingStateSpace: false,
                };
            }
        }
        return {
            ...current,
            ...persisted,
            sources: Object.keys(sources).length > 0 ? sources : current.sources,
        };
    },
    partialize: (state) => ({
        sources: Object.fromEntries(
            Object.entries(state.sources).map(([id, s]) => [id, {
                id: s.id,
                skiInput: s.skiInput,
                skiStrategy: s.skiStrategy,
                fontSize: s.fontSize,
                nodeSharing: s.nodeSharing,
                reductionSteps: s.reductionSteps.slice(0, 50),
                selectedChainStep: s.selectedChainStep,
                stateSpaceMaxNodes: s.stateSpaceMaxNodes,
                stateSpaceMaxDepth: s.stateSpaceMaxDepth,
            }])
        ),
        graphSteps: state.graphSteps,
        lambdaInputs: state.lambdaInputs,
        activeGraphBySource: state.activeGraphBySource,
        globalActiveGraph: state.globalActiveGraph,
    }),
}));
