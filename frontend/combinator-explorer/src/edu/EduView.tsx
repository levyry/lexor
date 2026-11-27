import { useEffect, useMemo, useState } from 'preact/hooks';
import { Codicon } from '../components/Codicon';
import { RenderStepTokens } from '../panels/WorksheetPanel';
import { BIRD_DEFS, EDU_PROBLEMS, EduProblem } from './problems';
import { validateAndExpandInput, VerifyOutcome, verifyProblemSolution } from './eduUtils';

const EDU_STORAGE_KEY = 'lexor-edu-storage';

interface PersistedEduState {
    solved: Record<string, string>;
    drafts: Record<string, string>;
    activeProblemId: string;
    unlockAll: boolean;
    sidebarOpen: boolean;
}

function loadEduState(): PersistedEduState {
    try {
        const raw = localStorage.getItem(EDU_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            return {
                solved: parsed.solved && typeof parsed.solved === 'object' ? parsed.solved : {},
                drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
                activeProblemId:
                    typeof parsed.activeProblemId === 'string' &&
                    EDU_PROBLEMS.some((p) => p.id === parsed.activeProblemId)
                        ? parsed.activeProblemId
                        : EDU_PROBLEMS[0].id,
                unlockAll: Boolean(parsed.unlockAll),
                sidebarOpen: typeof parsed.sidebarOpen === 'boolean' ? parsed.sidebarOpen : true,
            };
        }
    } catch {
        // Ignore corrupted storage
    }
    return {
        solved: {},
        drafts: {},
        activeProblemId: EDU_PROBLEMS[0].id,
        unlockAll: false,
        sidebarOpen: true,
    };
}

const btnBase =
    'bg-[#333] hover:bg-[#444] disabled:opacity-40 disabled:cursor-not-allowed border border-[#555] px-5 h-[46px] rounded text-white text-xl transition-colors cursor-pointer flex items-center justify-center shrink-0';

export const EduView = ({
    onOpenInExplorer,
}: {
    onOpenInExplorer: (skiExpression: string, title: string) => void;
}) => {
    const [state, setState] = useState<PersistedEduState>(() => loadEduState());
    const [outcomes, setOutcomes] = useState<Record<string, VerifyOutcome>>({});
    const [isChecking, setIsChecking] = useState(false);

    useEffect(() => {
        try {
            localStorage.setItem(EDU_STORAGE_KEY, JSON.stringify(state));
        } catch {
            // Ignore quota errors
        }
    }, [state]);

    const unlockedIds = useMemo(() => {
        const set = new Set<string>();
        if (state.unlockAll) {
            EDU_PROBLEMS.forEach((p) => set.add(p.id));
            return set;
        }
        if (EDU_PROBLEMS.length > 0) {
            set.add(EDU_PROBLEMS[0].id);
        }
        EDU_PROBLEMS.forEach((p, idx) => {
            if (state.solved[p.id] !== undefined) {
                set.add(p.id);
                if (idx + 1 < EDU_PROBLEMS.length) {
                    set.add(EDU_PROBLEMS[idx + 1].id);
                }
            }
        });
        return set;
    }, [state.solved, state.unlockAll]);

    const activeIndex = useMemo(() => {
        const idx = EDU_PROBLEMS.findIndex((p) => p.id === state.activeProblemId);
        return idx >= 0 ? idx : 0;
    }, [state.activeProblemId]);

    const problem: EduProblem = EDU_PROBLEMS[activeIndex];
    const currentInput = state.drafts[problem.id] ?? state.solved[problem.id] ?? '';
    const outcome = outcomes[problem.id] ?? null;
    const solvedCount = Object.keys(state.solved).length;

    const selectProblem = (id: string) => {
        if (!unlockedIds.has(id)) return;
        setState((prev) => ({ ...prev, activeProblemId: id }));
    };

    const setDraft = (val: string) => {
        setState((prev) => ({
            ...prev,
            drafts: { ...prev.drafts, [problem.id]: val },
        }));
    };

    const toggleSidebar = () => {
        setState((prev) => ({ ...prev, sidebarOpen: !prev.sidebarOpen }));
    };

    const handleCheck = async () => {
        if (isChecking) return;
        setIsChecking(true);
        try {
            const res = await verifyProblemSolution(currentInput, problem);
            setOutcomes((prev) => ({ ...prev, [problem.id]: res }));
            if (res.passed) {
                setState((prev) => ({
                    ...prev,
                    solved: { ...prev.solved, [problem.id]: currentInput.trim() },
                }));
            }
        } finally {
            setIsChecking(false);
        }
    };

    const handleOpenExplorer = () => {
        const validated = validateAndExpandInput(currentInput, problem);
        if (!validated.ok) {
            setOutcomes((prev) => ({
                ...prev,
                [problem.id]: {
                    passed: false,
                    expandedSki: null,
                    validationError: validated.error,
                    failedTest: null,
                    steps: [],
                },
            }));
            return;
        }
        const firstArgs = problem.testCases[0]?.args ?? '';
        const runnableExpr = firstArgs ? `(${validated.expanded}) ${firstArgs}` : validated.expanded;
        onOpenInExplorer(runnableExpr, `Challenge #${problem.number}`);
    };

    const canGoPrev = activeIndex > 0 && unlockedIds.has(EDU_PROBLEMS[activeIndex - 1].id);
    const nextProblem = activeIndex + 1 < EDU_PROBLEMS.length ? EDU_PROBLEMS[activeIndex + 1] : null;
    const canGoNext = Boolean(nextProblem && unlockedIds.has(nextProblem.id));

    return (
        <div className="flex flex-1 w-full min-h-0 bg-[#1e1e1e] text-gray-300 text-xl overflow-hidden">
            {/* Collapsible Left Rail / Challenge List */}
            <aside
                className={`${
                    state.sidebarOpen ? 'w-72' : 'w-14'
                } transition-[width] duration-150 ease-out shrink-0 bg-[#252526] border-r border-[#333] flex flex-col min-h-0 overflow-hidden`}
            >
                {state.sidebarOpen ? (
                    <>
                        <div className="h-13 px-4 border-b border-[#333] flex items-center justify-between gap-2 shrink-0 whitespace-nowrap">
                            <span className="text-gray-400">
                                {solvedCount} / {EDU_PROBLEMS.length}
                            </span>
                            <div className="flex items-center gap-3">
                                <label className="flex items-center gap-2 text-gray-400 hover:text-gray-200 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={state.unlockAll}
                                        onChange={(e) =>
                                            setState((prev) => ({
                                                ...prev,
                                                unlockAll: e.currentTarget.checked,
                                            }))
                                        }
                                        className="w-4 h-4 cursor-pointer"
                                    />
                                    <span>Unlock all</span>
                                </label>
                                <button
                                    type="button"
                                    onClick={toggleSidebar}
                                    className="text-gray-400 hover:text-white w-8 h-8 rounded hover:bg-[#333] cursor-pointer flex items-center justify-center shrink-0"
                                    title="Collapse challenge list"
                                >
                                    <Codicon name="chevron-left" />
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto py-2">
                            {EDU_PROBLEMS.map((p) => {
                                const unlocked = unlockedIds.has(p.id);
                                const active = p.id === problem.id;

                                return (
                                    <button
                                        key={p.id}
                                        type="button"
                                        disabled={!unlocked}
                                        onClick={() => selectProblem(p.id)}
                                        className={`w-full text-left px-4 py-2 truncate transition-colors ${
                                            active
                                                ? 'bg-[#37373d] text-white'
                                                : unlocked
                                                  ? 'text-gray-300 hover:bg-[#2a2d2e] cursor-pointer'
                                                  : 'text-gray-600 cursor-not-allowed'
                                        }`}
                                    >
                                        {p.number}. {p.title}
                                    </button>
                                );
                            })}
                        </div>
                    </>
                ) : (
                    <>
                        <div className="h-13 border-b border-[#333] flex items-center justify-center shrink-0">
                            <button
                                type="button"
                                onClick={toggleSidebar}
                                className="text-gray-400 hover:text-white w-9 h-9 rounded hover:bg-[#333] cursor-pointer flex items-center justify-center"
                                title="Expand challenge list"
                            >
                                <Codicon name="chevron-right" />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto py-2 flex flex-col items-center gap-1">
                            {EDU_PROBLEMS.map((p) => {
                                const unlocked = unlockedIds.has(p.id);
                                const active = p.id === problem.id;

                                return (
                                    <button
                                        key={p.id}
                                        type="button"
                                        disabled={!unlocked}
                                        onClick={() => selectProblem(p.id)}
                                        title={`${p.number}. ${p.title}`}
                                        className={`w-10 h-9 rounded text-base font-mono flex items-center justify-center shrink-0 transition-colors ${
                                            active
                                                ? 'bg-[#37373d] text-white'
                                                : unlocked
                                                  ? 'text-gray-400 hover:bg-[#2a2d2e] hover:text-gray-200 cursor-pointer'
                                                  : 'text-gray-600 cursor-not-allowed'
                                        }`}
                                    >
                                        {p.number}
                                    </button>
                                );
                            })}
                        </div>
                    </>
                )}
            </aside>

            {/* Main Area: centers Challenge column in the space beside the top-right box */}
            <main className="flex-1 overflow-y-auto p-8 min-w-0 text-[21px]">
                <div className="flex flex-col lg:flex-row items-start gap-8">
                    <div className="flex-1 w-full min-w-0">
                        <div className="w-full max-w-2xl mx-auto space-y-6">
                            <div className="flex items-center justify-between gap-4 border-b border-[#333] pb-5">
                                <div className="text-2xl text-white">
                                    {problem.number}. {problem.title}
                                </div>

                                <button
                                    type="button"
                                    disabled={!currentInput.trim()}
                                    onClick={handleOpenExplorer}
                                    className={btnBase}
                                >
                                    Open in Explorer
                                </button>
                            </div>

                            <p className="text-gray-300 leading-relaxed">{problem.description}</p>

                            <div className="bg-[#252526] border border-[#333] rounded px-5 py-4 font-mono text-gray-200">
                                {problem.rule}
                            </div>

                            <div className="flex items-center gap-2.5 pt-1">
                                <input
                                    type="text"
                                    value={currentInput}
                                    onInput={(e) => setDraft(e.currentTarget.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            handleCheck();
                                        }
                                    }}
                                    placeholder="Expression..."
                                    spellcheck={false}
                                    className="flex-1 min-w-0 bg-[#252526] border border-[#444] focus:border-[#666] rounded px-4 h-[46px] font-mono text-white outline-none"
                                />
                                <button
                                    type="button"
                                    disabled={isChecking || !currentInput.trim()}
                                    onClick={handleCheck}
                                    className={btnBase}
                                >
                                    {isChecking ? 'Checking...' : 'Check'}
                                </button>
                                <button
                                    type="button"
                                    disabled={!canGoPrev}
                                    onClick={() => selectProblem(EDU_PROBLEMS[activeIndex - 1].id)}
                                    className={btnBase}
                                >
                                    Prev
                                </button>
                                <button
                                    type="button"
                                    disabled={!canGoNext}
                                    onClick={() => nextProblem && selectProblem(nextProblem.id)}
                                    className={btnBase}
                                >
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
                                        <div className="text-gray-200">Passed.</div>
                                    ) : (
                                        outcome.failedTest && (
                                            <div className="border border-[#444] bg-[#252526] rounded px-5 py-4 font-mono space-y-1.5">
                                                <div className="text-gray-400">
                                                    Failed on: {outcome.failedTest.label}
                                                </div>
                                                <div>Expected: {outcome.failedTest.expected}</div>
                                                <div className="text-red-400 break-all">
                                                    Actual:{' '}
                                                    {outcome.failedTest.error ??
                                                        outcome.failedTest.actual}
                                                </div>
                                            </div>
                                        )
                                    )}

                                    {outcome.steps.length > 0 && (
                                        <div className="border border-[#333] bg-[#252526]/50 rounded p-5 font-mono leading-relaxed max-h-[420px] overflow-y-auto">
                                            {outcome.steps.map((stepTokens, idx) => (
                                                <div
                                                    key={idx}
                                                    className="flex flex-wrap items-center gap-x-[3px] mb-1.5"
                                                >
                                                    <span className="text-gray-500 mr-4 select-none w-10 text-right">
                                                        {(idx + 1).toString().padStart(2, '0')}.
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

                    {/* Top-Right Allowed Combinators Box */}
                    <div className="shrink-0 bg-[#252526] border border-[#333] rounded px-5 py-4 text-xl">
                        <div className="text-gray-400 pb-2.5 mb-3 border-b border-[#333]">
                            Allowed combinators
                        </div>
                        <div className="space-y-2 font-mono text-gray-300">
                            {problem.allowedBirds.map((sym) => {
                                const def = BIRD_DEFS[sym];
                                return <div key={sym}>{def ? def.rule : sym}</div>;
                            })}
                            {(problem.allowedOps ?? []).map((op) => (
                                <div key={op}>
                                    ({op}) x y = x {op} y
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
};
