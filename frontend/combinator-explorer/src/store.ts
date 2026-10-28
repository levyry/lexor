import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { desugar_ski_church } from './wasm/lexor_api.js';
import { runWorkerTask } from './workers/workerClient';

export interface CombinatorStats {
    node_count: number;
    leaf_count: number;
    tree_depth: number;
    s_count: number;
    k_count: number;
    i_count: number;
    b_count: number;
    c_count: number;
    prim_count: number;
}

export interface CompiledSkiVariant {
    ski: string | null;
    stats: CombinatorStats | null;
    error: string | null;
}

export interface LambdaConversionState {
    kiselyov: CompiledSkiVariant | null;
    naive: CompiledSkiVariant | null;
    error: string | null;
}

export interface SkiConversionState {
    lambda: string | null;
    stats: CombinatorStats | null;
    error: string | null;
}

export interface Source {
    id: number;
    skiInput: string;
    lambdaInput: string;
    skiStrategy: string;
    fontSize: number;
    nodeSharing: boolean;
    desugarChurch: boolean;
    reductionSteps: any[];
    selectedChainStep: number;
    skiConvertSource: 'input' | 'step';
    graphHistory: any[][];
    skiConversion: SkiConversionState;
    lambdaConversion: LambdaConversionState;
    stateSpace: any | null;
    selectedNodeId: number;
    error: string | null;
    isGeneratingStateSpace?: boolean;
}

interface AppState {
    sources: Record<number, Source>;
    graphSteps: Record<string, number>;
    setGraphStep: (id: string, step: number) => void;
    activeGraphBySource: Record<number, string>;
    setActiveGraphForSource: (sourceId: number, panelId: string) => void;
    globalActiveGraph: string | null;
    addSource: () => number;
    removeSource: (id: number) => void;
    updateSource: (id: number, updater: Partial<Source> | ((s: Source) => Partial<Source>)) => void;
    evaluate: (id: number) => Promise<void> | void;
    convertSkiToLambda: (id: number, overrideInput?: string) => Promise<void> | void;
    convertLambdaToSki: (id: number) => Promise<void> | void;
    loadSkiIntoWorksheet: (id: number, ski: string) => Promise<void> | void;
    loadLambdaFromSki: (id: number, lambda: string) => Promise<void> | void;
    desugarSkiInput: (id: number) => void;
    generateStateSpace: (id: number) => Promise<void> | void;
}

const emptySkiConversion = (): SkiConversionState => ({
    lambda: null,
    stats: null,
    error: null,
});

const emptyLambdaConversion = (): LambdaConversionState => ({
    kiselyov: null,
    naive: null,
    error: null,
});

const createDefaultSource = (id: number): Source => ({
    id,
    skiInput: "SKISKI",
    lambdaInput: "\\x.\\y.\\z.x z (y z)",
    skiStrategy: "NormalForm",
    fontSize: 20,
    nodeSharing: true,
    desugarChurch: false,
    reductionSteps: [],
    selectedChainStep: 0,
    skiConvertSource: 'input',
    graphHistory: [],
    skiConversion: emptySkiConversion(),
    lambdaConversion: emptyLambdaConversion(),
    stateSpace: null,
    error: null,
    selectedNodeId: 0,
    isGeneratingStateSpace: false,
});

// Track latest worker request sequence per source to ignore stale out-of-order responses
const evalSeq: Record<number, number> = {};
const skiConvSeq: Record<number, number> = {};
const lamConvSeq: Record<number, number> = {};

export const useStore = create<AppState>()(persist((set, get) => ({
    sources: { 1: createDefaultSource(1) },
    graphSteps: {},
    setGraphStep: (id, step) => set(s => ({ graphSteps: { ...s.graphSteps, [id]: step } })),
    activeGraphBySource: {},
    globalActiveGraph: null,
    setActiveGraphForSource: (sourceId, panelId) => set(s => ({
        activeGraphBySource: { ...s.activeGraphBySource, [sourceId]: panelId },
        globalActiveGraph: panelId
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
    updateSource: (id, updater) => set(s => {
        const src = s.sources[id];
        if (!src) return s;
        return { sources: { ...s.sources, [id]: { ...src, ...(typeof updater === 'function' ? updater(src) : updater) } } };
    }),
    desugarSkiInput: (id) => {
        try {
            const src = get().sources[id];
            if (!src) return;
            const desugared = desugar_ski_church(src.skiInput);
            get().updateSource(id, { skiInput: desugared });
        } catch (e) {
            console.error('Failed to desugar Church numerals:', e);
        }
    },
    convertSkiToLambda: async (id, overrideInput) => {
        const src = get().sources[id];
        if (!src) return;
        const input = overrideInput ?? src.skiInput;
        const seq = (skiConvSeq[id] = (skiConvSeq[id] || 0) + 1);
        try {
            const result = await runWorkerTask({ type: "SkiToLambda", source_id: id, input });
            if (skiConvSeq[id] !== seq) return;
            get().updateSource(id, {
                skiConversion: {
                    lambda: result.lambda ?? null,
                    stats: result.stats ?? null,
                    error: result.error ?? null,
                }
            });
        } catch (e) {
            if (skiConvSeq[id] !== seq) return;
            get().updateSource(id, {
                skiConversion: {
                    lambda: null,
                    stats: null,
                    error: String(e),
                }
            });
        }
    },
    convertLambdaToSki: async (id) => {
        const src = get().sources[id];
        if (!src) return;
        const input = src.lambdaInput;
        const seq = (lamConvSeq[id] = (lamConvSeq[id] || 0) + 1);
        try {
            const result = await runWorkerTask({ type: "LambdaToSki", source_id: id, input });
            if (lamConvSeq[id] !== seq) return;
            get().updateSource(id, {
                lambdaConversion: {
                    kiselyov: result.kiselyov ?? null,
                    naive: result.naive ?? null,
                    error: result.error ?? null,
                }
            });
        } catch (e) {
            if (lamConvSeq[id] !== seq) return;
            get().updateSource(id, {
                lambdaConversion: {
                    kiselyov: null,
                    naive: null,
                    error: String(e),
                }
            });
        }
    },
    loadSkiIntoWorksheet: async (id, ski) => {
        get().updateSource(id, { skiInput: ski, selectedChainStep: 0 });
        await get().evaluate(id);
    },
    loadLambdaFromSki: async (id, lambda) => {
        get().updateSource(id, { lambdaInput: lambda });
        await get().convertLambdaToSki(id);
    },
    evaluate: async (id) => {
        const src = get().sources[id];
        if (!src) return;
        const seq = (evalSeq[id] = (evalSeq[id] || 0) + 1);

        try {
            const result = await runWorkerTask({
                type: "Reduction",
                source_id: id,
                strategy: src.skiStrategy,
                wants_steps: true,
                wants_graph: true,
                desugar_church: src.desugarChurch ?? false,
                input: src.skiInput,
            });
            if (evalSeq[id] !== seq) return;

            if (result.error) throw new Error(result.error);

            get().updateSource(id, {
                error: null,
                reductionSteps: result.steps || [],
                graphHistory: result.graph_nodes || [],
            });
        } catch (e) {
            if (evalSeq[id] !== seq) return;
            get().updateSource(id, { error: String(e) });
        }
    },
    generateStateSpace: async (id) => {
        const src = get().sources[id];
        if (!src) return;
        get().updateSource(id, { isGeneratingStateSpace: true, error: null });
        try {
            const result = await runWorkerTask({
                type: "StateSpace", source_id: id, input: src.skiInput
            });
            if (result.error) throw new Error(result.error);
            if (result.result?.Ok) {
                get().updateSource(id, {
                    stateSpace: result.result.Ok,
                    error: null,
                    selectedNodeId: 0,
                    isGeneratingStateSpace: false
                });
            } else if (result.result?.Err) {
                throw new Error(result.result.Err);
            }
        } catch (e) {
            get().updateSource(id, { error: String(e), isGeneratingStateSpace: false });
        }
    }
}), {
    name: 'lexor-state-storage',
    merge: (persistedState: any, currentState) => {
        if (!persistedState || typeof persistedState !== 'object') return currentState;
        const rawSources = persistedState.sources || {};
        const mergedSources: Record<number, Source> = {};
        for (const [idStr, saved] of Object.entries(rawSources)) {
            const numId = Number(idStr);
            if (!Number.isNaN(numId) && saved && typeof saved === 'object') {
                const def = createDefaultSource(numId);
                const s = saved as Partial<Source>;
                mergedSources[numId] = {
                    ...def,
                    skiInput: typeof s.skiInput === 'string' ? s.skiInput : def.skiInput,
                    lambdaInput: typeof s.lambdaInput === 'string' ? s.lambdaInput : def.lambdaInput,
                    skiStrategy: s.skiStrategy === 'WeakHeadNormalForm' ? 'WeakHeadNormalForm' : 'NormalForm',
                    fontSize: typeof s.fontSize === 'number' ? s.fontSize : def.fontSize,
                    nodeSharing: typeof s.nodeSharing === 'boolean' ? s.nodeSharing : def.nodeSharing,
                    desugarChurch: typeof s.desugarChurch === 'boolean' ? s.desugarChurch : def.desugarChurch,
                    reductionSteps: Array.isArray(s.reductionSteps) ? s.reductionSteps : [],
                    selectedChainStep: typeof s.selectedChainStep === 'number' ? s.selectedChainStep : 0,
                    skiConvertSource: s.skiConvertSource === 'step' ? 'step' : 'input',
                };
            }
        }
        return {
            ...currentState,
            ...persistedState,
            sources: Object.keys(mergedSources).length > 0 ? mergedSources : currentState.sources,
        };
    },
    partialize: (state) => ({
        sources: Object.fromEntries(
            Object.entries(state.sources).map(([id, s]) => [
                id,
                {
                    id: s.id,
                    skiInput: s.skiInput,
                    lambdaInput: s.lambdaInput,
                    skiStrategy: s.skiStrategy,
                    fontSize: s.fontSize,
                    nodeSharing: s.nodeSharing,
                    desugarChurch: s.desugarChurch,
                    reductionSteps: s.reductionSteps?.slice(0, 50) || [],
                    selectedChainStep: s.selectedChainStep ?? 0,
                    skiConvertSource: s.skiConvertSource ?? 'input',
                    graphHistory: [],
                    stateSpace: null,
                    selectedNodeId: 0,
                    error: null,
                    isGeneratingStateSpace: false,
                }
            ])
        ),
        graphSteps: state.graphSteps,
        activeGraphBySource: state.activeGraphBySource,
        globalActiveGraph: state.globalActiveGraph,
    }),
}));
