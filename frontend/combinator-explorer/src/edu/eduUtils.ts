import { runWorkerTask } from '../workers/workerClient';
import { BIRD_DEFS, EduProblem } from './problems';

const MAX_VERIFY_STEPS = 500;
const MAX_DISPLAY_STEPS = 60;
const EDU_SOURCE_ID = 9999;

export interface FailedTestInfo {
    label: string;
    expected: string;
    actual: string | null;
    error: string | null;
}

export interface VerifyOutcome {
    passed: boolean;
    expandedSki: string | null;
    validationError: string | null;
    failedTest: FailedTestInfo | null;
    steps: any[][];
}

export function validateAndExpandInput(
    rawInput: string,
    problem: EduProblem
): { ok: true; expanded: string } | { ok: false; error: string } {
    const trimmed = rawInput.trim();
    if (!trimmed) {
        return { ok: false, error: 'Enter a combinator expression.' };
    }

    const allowedSummary = [
        ...problem.allowedBirds,
        ...(problem.allowedOps ?? []),
        ...(problem.allowNumbers ? ['0-9'] : []),
    ].join(', ');

    const bracketStack: string[] = [];
    let expanded = '';

    for (let i = 0; i < trimmed.length; i++) {
        const ch = trimmed[i];

        if (/\s/.test(ch)) {
            expanded += ch;
            continue;
        }

        if (ch === '(' || ch === '[') {
            bracketStack.push(ch === '(' ? ')' : ']');
            expanded += ch;
            continue;
        }

        if (ch === ')' || ch === ']') {
            const expectedClose = bracketStack.pop();
            if (expectedClose !== ch) {
                return { ok: false, error: `Unmatched '${ch}' in expression.` };
            }
            expanded += ch;
            continue;
        }

        if (/[a-zA-Z]/.test(ch)) {
            const upper = ch.toUpperCase();
            if (!problem.allowedBirds.includes(upper)) {
                const known = BIRD_DEFS[upper];
                if (known) {
                    return {
                        ok: false,
                        error: `'${upper}' (${known.name}) is not allowed here. Allowed: ${allowedSummary}`,
                    };
                }
                return {
                    ok: false,
                    error: `Unknown symbol '${ch}'. Allowed: ${allowedSummary}`,
                };
            }
            const def = BIRD_DEFS[upper];
            expanded += def ? def.skibc : upper;
            continue;
        }

        if (/[0-9]/.test(ch)) {
            if (!problem.allowNumbers) {
                return {
                    ok: false,
                    error: `Number literals are not allowed here. Allowed: ${allowedSummary}`,
                };
            }
            expanded += ch;
            continue;
        }

        if ('+-*/^=<>'.includes(ch)) {
            if (!problem.allowedOps?.includes(ch)) {
                return {
                    ok: false,
                    error: `Operator '${ch}' is not allowed here. Allowed: ${allowedSummary}`,
                };
            }
            expanded += ch;
            continue;
        }

        return {
            ok: false,
            error: `Unexpected character '${ch}'. Allowed: ${allowedSummary}`,
        };
    }

    if (bracketStack.length > 0) {
        return {
            ok: false,
            error: `Unclosed parenthesis — expected '${bracketStack[bracketStack.length - 1]}'.`,
        };
    }

    return { ok: true, expanded };
}

export async function verifyProblemSolution(
    rawInput: string,
    problem: EduProblem
): Promise<VerifyOutcome> {
    const validated = validateAndExpandInput(rawInput, problem);
    if (!validated.ok) {
        return {
            passed: false,
            expandedSki: null,
            validationError: validated.error,
            failedTest: null,
            steps: [],
        };
    }

    const { expanded } = validated;
    let firstSteps: any[][] = [];

    for (let idx = 0; idx < problem.testCases.length; idx++) {
        const tc = problem.testCases[idx];
        const expr = `(${expanded}) ${tc.args}`;
        try {
            const resp = await runWorkerTask({
                type: 'Reduction',
                source_id: EDU_SOURCE_ID,
                strategy: 'NormalForm',
                wants_steps: true,
                wants_graph: false,
                desugar_church: false,
                max_steps: MAX_VERIFY_STEPS,
                input: expr,
            });

            const steps: any[][] = Array.isArray(resp.steps)
                ? resp.steps.slice(0, MAX_DISPLAY_STEPS)
                : [];
            if (idx === 0) {
                firstSteps = steps;
            }

            if (resp.error) {
                return {
                    passed: false,
                    expandedSki: expanded,
                    validationError: null,
                    failedTest: {
                        label: tc.label,
                        expected: tc.expected,
                        actual: null,
                        error: resp.error,
                    },
                    steps,
                };
            }

            const actual = resp.result ?? '';
            if (actual !== tc.expected) {
                return {
                    passed: false,
                    expandedSki: expanded,
                    validationError: null,
                    failedTest: {
                        label: tc.label,
                        expected: tc.expected,
                        actual,
                        error: null,
                    },
                    steps,
                };
            }
        } catch (err: any) {
            return {
                passed: false,
                expandedSki: expanded,
                validationError: null,
                failedTest: {
                    label: tc.label,
                    expected: tc.expected,
                    actual: null,
                    error: err?.message || String(err),
                },
                steps: [],
            };
        }
    }

    return {
        passed: true,
        expandedSki: expanded,
        validationError: null,
        failedTest: null,
        steps: firstSteps,
    };
}
