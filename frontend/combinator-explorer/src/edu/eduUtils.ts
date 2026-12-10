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
    if (!trimmed) return { ok: false, error: 'Enter a combinator expression.' };

    const allowed = [
        ...problem.allowedBirds,
        ...(problem.allowedOps ?? []),
        ...(problem.allowNumbers ? ['0-9'] : []),
    ].join(', ');
    const err = (msg: string) => ({ ok: false as const, error: `${msg} Allowed: ${allowed}` });

    let depth = 0;
    let expanded = '';

    for (let i = 0; i < trimmed.length; i++) {
        const ch = trimmed[i];
        if (/\s/.test(ch)) { expanded += ch; continue; }
        if (ch === '(') { depth++; expanded += ch; continue; }
        if (ch === ')') {
            if (depth === 0) return { ok: false, error: "Unmatched ')' in expression." };
            depth--;
            expanded += ch;
            continue;
        }
        if (/[a-zA-Z]/.test(ch)) {
            const upper = ch.toUpperCase();
            if (!problem.allowedBirds.includes(upper)) {
                const known = BIRD_DEFS[upper];
                return err(known ? `'${upper}' (${known.name}) is not allowed here.` : `Unknown symbol '${ch}'.`);
            }
            expanded += BIRD_DEFS[upper]?.skibc ?? upper;
            continue;
        }
        if (/[0-9]/.test(ch)) {
            if (!problem.allowNumbers) return err('Number literals are not allowed here.');
            expanded += ch;
            continue;
        }
        if (trimmed.startsWith('==', i)) {
            if (!problem.allowedOps?.includes('==')) return err("Operator '==' is not allowed here.");
            expanded += '==';
            i++;
            continue;
        }
        if ('+-*/^<>'.includes(ch)) {
            if (!problem.allowedOps?.includes(ch)) return err(`Operator '${ch}' is not allowed here.`);
            expanded += ch;
            continue;
        }
        return err(`Unexpected character '${ch}'.`);
    }

    if (depth > 0) return { ok: false, error: "Unclosed parenthesis, expected ')'." };
    return { ok: true, expanded };
}

export async function verifyProblemSolution(rawInput: string, problem: EduProblem): Promise<VerifyOutcome> {
    const validated = validateAndExpandInput(rawInput, problem);
    if (!validated.ok) {
        return { passed: false, expandedSki: null, validationError: validated.error, failedTest: null, steps: [] };
    }

    const { expanded } = validated;
    let firstSteps: any[][] = [];

    for (let i = 0; i < problem.testCases.length; i++) {
        const tc = problem.testCases[i];
        try {
            const resp = await runWorkerTask({
                type: 'Reduction',
                source_id: EDU_SOURCE_ID,
                strategy: 'NormalForm',
                wants_steps: true,
                wants_graph: false,
                desugar_church: false,
                max_steps: MAX_VERIFY_STEPS,
                input: `(${expanded}) ${tc.args}`,
            });

            const steps: any[][] = Array.isArray(resp.steps) ? resp.steps.slice(0, MAX_DISPLAY_STEPS) : [];
            if (i === 0) firstSteps = steps;

            if (resp.error || (resp.result ?? '') !== tc.expected) {
                return {
                    passed: false,
                    expandedSki: expanded,
                    validationError: null,
                    failedTest: {
                        label: tc.label,
                        expected: tc.expected,
                        actual: resp.error ? null : (resp.result ?? ''),
                        error: resp.error ?? null,
                    },
                    steps,
                };
            }
        } catch (e: any) {
            return {
                passed: false,
                expandedSki: expanded,
                validationError: null,
                failedTest: { label: tc.label, expected: tc.expected, actual: null, error: e?.message || String(e) },
                steps: [],
            };
        }
    }

    return { passed: true, expandedSki: expanded, validationError: null, failedTest: null, steps: firstSteps };
}
