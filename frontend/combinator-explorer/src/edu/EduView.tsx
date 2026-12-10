import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Codicon } from '../components/Codicon';
import { RenderStepTokens } from '../panels/WorksheetPanel';
import { BIRD_DEFS, EDU_PROBLEMS } from './problems';
import { validateAndExpandInput, VerifyOutcome, verifyProblemSolution } from './eduUtils';

const EDU_KEY = 'lexor-edu-storage';

interface EduState {
    solved: Record<string, string>;
    drafts: Record<string, string>;
    activeProblemId: string;
    unlockAll: boolean;
    sidebarOpen: boolean;
}

const DEFAULT_STATE: EduState = {
    solved: {},
    drafts: {},
    activeProblemId: EDU_PROBLEMS[0].id,
    unlockAll: false,
    sidebarOpen: true,
};

function loadEduState(): EduState {
    try {
        const raw = localStorage.getItem(EDU_KEY);
        if (!raw) return DEFAULT_STATE;
        const p = JSON.parse(raw);
        return {
            solved: p.solved && typeof p.solved === 'object' ? p.solved : {},
            drafts: p.drafts && typeof p.drafts === 'object' ? p.drafts : {},
            activeProblemId: EDU_PROBLEMS.some(x => x.id === p.activeProblemId) ? p.activeProblemId : EDU_PROBLEMS[0].id,
            unlockAll: Boolean(p.unlockAll),
            sidebarOpen: typeof p.sidebarOpen === 'boolean' ? p.sidebarOpen : true,
        };
    } catch {
        return DEFAULT_STATE;
    }
}

const btnCls = 'bg-[#333] hover:bg-[#444] disabled:opacity-40 disabled:cursor-not-allowed border border-[#555] focus:outline-none focus:border-blue-500 px-5 h-[46px] rounded text-white text-xl transition-colors cursor-pointer flex items-center justify-center shrink-0';

export const EduView = ({ onOpenInExplorer }: { onOpenInExplorer: (skiExpression: string, title: string) => void }) => {
    const [state, setState] = useState<EduState>(loadEduState);
    const [outcomes, setOutcomes] = useState<Record<string, VerifyOutcome>>({});
    const [isChecking, setIsChecking] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const nextBtnRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        try { localStorage.setItem(EDU_KEY, JSON.stringify(state)); } catch {}
    }, [state]);

    const unlockedIds = useMemo(() => {
        if (state.unlockAll) return new Set(EDU_PROBLEMS.map(p => p.id));
        const set = new Set<string>([EDU_PROBLEMS[0].id]);
        EDU_PROBLEMS.forEach((p, idx) => {
            if (state.solved[p.id] !== undefined) {
                set.add(p.id);
                if (EDU_PROBLEMS[idx + 1]) set.add(EDU_PROBLEMS[idx + 1].id);
            }
        });
        return set;
    }, [state.solved, state.unlockAll]);

    const activeIdx = Math.max(0, EDU_PROBLEMS.findIndex(p => p.id === state.activeProblemId));
    const problem = EDU_PROBLEMS[activeIdx];
    const currentInput = state.drafts[problem.id] ?? state.solved[problem.id] ?? '';
    const outcome = outcomes[problem.id] ?? null;

    const selectProblem = (id: string) => {
        if (!unlockedIds.has(id)) return;
        setState(prev => ({ ...prev, activeProblemId: id }));
        requestAnimationFrame(() => inputRef.current?.focus());
    };

    const handleCheck = async () => {
        if (isChecking || !currentInput.trim()) return;
        setIsChecking(true);
        try {
            const res = await verifyProblemSolution(currentInput, problem);
            setOutcomes(prev => ({ ...prev, [problem.id]: res }));
            if (res.passed) {
                setState(prev => ({ ...prev, solved: { ...prev.solved, [problem.id]: currentInput.trim() } }));
                if (EDU_PROBLEMS[activeIdx + 1]) {
                    requestAnimationFrame(() => nextBtnRef.current?.focus());
                }
            }
        } finally {
            setIsChecking(false);
        }
    };

    const handleOpenExplorer = () => {
        const res = validateAndExpandInput(currentInput, problem);
        if (!res.ok) {
            setOutcomes(prev => ({
                ...prev,
                [problem.id]: { passed: false, expandedSki: null, validationError: res.error, failedTest: null, steps: [] },
            }));
            return;
        }
        const args = problem.testCases[0]?.args ?? '';
        onOpenInExplorer(args ? `(${res.expanded}) ${args}` : res.expanded, `Trainer #${problem.number}`);
    };

    const prevProb = EDU_PROBLEMS[activeIdx - 1];
    const nextProb = EDU_PROBLEMS[activeIdx + 1];

    return (
        <div className="flex flex-1 w-full min-h-0 bg-[#1e1e1e] text-gray-300 text-xl overflow-hidden">
            <aside className={`${state.sidebarOpen ? 'w-72' : 'w-14'} transition-[width] duration-150 shrink-0 bg-[#252526] border-r border-[#333] flex flex-col min-h-0 overflow-hidden`}>
                <div className={`h-13 border-b border-[#333] flex items-center shrink-0 ${state.sidebarOpen ? 'px-4 justify-between gap-2 whitespace-nowrap' : 'justify-center'}`}>
                    {state.sidebarOpen && (
                        <>
                            <span className="text-gray-400">{Object.keys(state.solved).length} / {EDU_PROBLEMS.length}</span>
                            <label className="flex items-center gap-2 text-gray-400 hover:text-gray-200 cursor-pointer select-none ml-auto mr-1">
                                <input
                                    type="checkbox"
                                    checked={state.unlockAll}
                                    onChange={e => setState(prev => ({ ...prev, unlockAll: e.currentTarget.checked }))}
                                    className="w-4 h-4 cursor-pointer"
                                />
                                <span>Unlock all</span>
                            </label>
                        </>
                    )}
                    <button
                        type="button"
                        onClick={() => setState(prev => ({ ...prev, sidebarOpen: !prev.sidebarOpen }))}
                        className="text-gray-400 hover:text-white w-8 h-8 rounded hover:bg-[#333] cursor-pointer flex items-center justify-center shrink-0"
                        title={state.sidebarOpen ? 'Collapse list' : 'Expand list'}
                    >
                        <Codicon name={state.sidebarOpen ? 'chevron-left' : 'chevron-right'} />
                    </button>
                </div>

                <div className={`flex-1 overflow-y-auto py-2 ${state.sidebarOpen ? '' : 'flex flex-col items-center gap-1'}`}>
                    {EDU_PROBLEMS.map(p => {
                        const unlocked = unlockedIds.has(p.id);
                        const active = p.id === problem.id;
                        const stateCls = active
                            ? 'bg-[#37373d] text-white'
                            : unlocked
                              ? 'text-gray-300 hover:bg-[#2a2d2e] cursor-pointer'
                              : 'text-gray-600 cursor-not-allowed';

                        return (
                            <button
                                key={p.id}
                                type="button"
                                disabled={!unlocked}
                                onClick={() => selectProblem(p.id)}
                                title={`${p.number}. ${p.title}`}
                                className={
                                    state.sidebarOpen
                                        ? `w-full text-left px-4 py-2 truncate transition-colors ${stateCls}`
                                        : `w-10 h-9 rounded text-base font-mono flex items-center justify-center shrink-0 transition-colors ${stateCls}`
                                }
                            >
                                {state.sidebarOpen ? `${p.number}. ${p.title}` : p.number}
                            </button>
                        );
                    })}
                </div>
            </aside>

            <main className="flex-1 overflow-y-auto p-8 min-w-0 text-[21px]">
                <div className="flex flex-col lg:flex-row items-start gap-8">
                    <div className="flex-1 w-full min-w-0">
                        <div className="w-full max-w-2xl mx-auto space-y-6">
                            <div className="flex items-center justify-between gap-4 border-b border-[#333] pb-5">
                                <div className="text-2xl text-white">{problem.number}. {problem.title}</div>
                                <button type="button" disabled={!currentInput.trim()} onClick={handleOpenExplorer} className={btnCls}>
                                    Open in Explorer
                                </button>
                            </div>

                            <p className="text-gray-300 leading-relaxed">{problem.description}</p>

                            <div className="bg-[#252526] border border-[#333] rounded px-5 py-4 font-mono text-gray-200">
                                {problem.rule}
                            </div>

                            <div className="flex items-center gap-2.5 pt-1">
                                <input
                                    ref={inputRef}
                                    type="text"
                                    value={currentInput}
                                    onInput={e => setState(prev => ({ ...prev, drafts: { ...prev.drafts, [problem.id]: e.currentTarget.value } }))}
                                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleCheck(); } }}
                                    placeholder="Expression..."
                                    spellcheck={false}
                                    className="flex-1 min-w-0 bg-[#252526] border border-[#444] focus:border-[#666] rounded px-4 h-[46px] font-mono text-white outline-none"
                                />
                                <button type="button" disabled={isChecking || !currentInput.trim()} onClick={handleCheck} className={btnCls}>
                                    {isChecking ? 'Checking...' : 'Check'}
                                </button>
                                <button type="button" disabled={!prevProb || !unlockedIds.has(prevProb.id)} onClick={() => prevProb && selectProblem(prevProb.id)} className={btnCls}>
                                    Prev
                                </button>
                                <button ref={nextBtnRef} type="button" disabled={!nextProb || !unlockedIds.has(nextProb.id)} onClick={() => nextProb && selectProblem(nextProb.id)} className={btnCls}>
                                    Next
                                </button>
                            </div>

                            {outcome && (
                                <div className="space-y-5 pt-2">
                                    {outcome.validationError ? (
                                        <div className="border border-[#444] bg-[#252526] rounded px-5 py-4 font-mono text-red-400">
                                            {outcome.validationError}
                                        </div>
                                    ) : outcome.passed ? (
                                        <div className="text-gray-200">Correct!</div>
                                    ) : outcome.failedTest && (
                                        <div className="border border-[#444] bg-[#252526] rounded px-5 py-4 font-mono space-y-1.5">
                                            <div className="text-gray-400">Failed on: {outcome.failedTest.label}</div>
                                            <div>Expected: {outcome.failedTest.expected}</div>
                                            <div className="text-red-400 break-all">
                                                Actual: {outcome.failedTest.error ?? outcome.failedTest.actual}
                                            </div>
                                        </div>
                                    )}

                                    {outcome.steps.length > 0 && (
                                        <div className="border border-[#333] bg-[#252526]/50 rounded p-5 font-mono leading-relaxed max-h-[420px] overflow-y-auto">
                                            {outcome.steps.map((stepTokens, idx) => (
                                                <div key={idx} className="flex flex-wrap items-center gap-x-[3px] mb-1.5">
                                                    <span className="text-gray-500 mr-4 select-none w-10 text-right">
                                                        {String(idx + 1).padStart(2, '0')}.
                                                    </span>
                                                    <RenderStepTokens stepTokens={stepTokens} />
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="shrink-0 bg-[#252526] border border-[#333] rounded px-5 py-4 text-xl">
                        <div className="text-gray-400 pb-2.5 mb-3 border-b border-[#333]">Allowed combinators</div>
                        <div className="space-y-2 font-mono text-gray-300">
                            {problem.allowedBirds.map(sym => (
                                <div key={sym}>{BIRD_DEFS[sym]?.rule ?? sym}</div>
                            ))}
                            {(problem.allowedOps ?? []).map(op => (
                                <div key={op}>({op}) x y = x {op} y</div>
                            ))}
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
};
