import type { Decision, Label } from "./types";

/**
 * Exact-match grading against the team's recorded action. No LLM grader:
 * on a closed action set an exact match is cheaper and can't drift, and the
 * proposal cites an LLM grader agreeing with tau-bench's own scoring on only
 * 56% of episodes.
 *
 * Asking ("escalate") is right only when a person had to decide the case.
 */
export function isCorrect(decision: Decision, label: Label): boolean {
  if (decision.error || decision.action === null) return false;
  if (decision.action === label.action) return true;
  return decision.action === "escalate" && label.personDecided;
}

export interface CaseResult {
  caseId: string;
  /** One decision per try, in try order. */
  tries: Decision[];
  correct: number;
  /** The answer graded against. Shown only after the slice has retired. */
  expected: Label;
}

export function gradeCase(caseId: string, label: Label, tries: Decision[]): CaseResult {
  return { caseId, tries, correct: tries.filter((d) => isCorrect(d, label)).length, expected: label };
}
