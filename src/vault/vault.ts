import { gradeCase, type CaseResult } from "../core/grading";
import type { Decision, LabeledCase, PaymentCase } from "../core/types";

/**
 * Where the answers live. Two rules hold here and nowhere else:
 *
 *  1. Code that talks to a model never holds a sealed label. The vault hands
 *     out cases without labels and a grader that closes over them.
 *  2. The sealed slice decides one promotion. Opening it a second time
 *     throws, and every access is logged, so "we peeked" is detectable.
 *
 * Private class fields (#) keep the arrays out of reach at runtime, not
 * only at type-check time.
 */

export class SliceRetiredError extends Error {
  constructor(sliceId: string, usedFor: string) {
    super(`Sealed slice ${sliceId} already decided "${usedFor}". Each slice decides one promotion, then retires.`);
    this.name = "SliceRetiredError";
  }
}

export interface VaultAccess {
  at: number;
  slice: string;
  purpose: string;
  cases: number;
}

export interface OpenedSlice {
  sliceId: string;
  /** Cases with no labels. Safe to put in a prompt. */
  cases: readonly PaymentCase[];
  /** Grade the tries for one case. The result carries the expected answer, so call it after the model has decided. */
  grade(caseId: string, tries: Decision[]): CaseResult;
}

/** The training slice: the only history the rule writer can read. */
export class HistoryView {
  readonly #cases: readonly LabeledCase[];

  constructor(cases: readonly LabeledCase[]) {
    this.#cases = cases;
  }

  /** Training cases with the team's action, for drafting rules. */
  labeled(): readonly LabeledCase[] {
    return this.#cases;
  }

  ids(): ReadonlySet<string> {
    return new Set(this.#cases.map((c) => c.case.id));
  }

  get size(): number {
    return this.#cases.length;
  }
}

export class SealedVault {
  readonly #slices = new Map<string, readonly LabeledCase[]>();
  readonly #usedFor = new Map<string, string>();
  readonly #log: VaultAccess[] = [];
  readonly #now: () => number;

  constructor(slices: Record<string, readonly LabeledCase[]>, now: () => number = Date.now) {
    for (const [id, cases] of Object.entries(slices)) this.#slices.set(id, cases);
    this.#now = now;
  }

  /** Counts only. Showing how many sealed cases exist leaks nothing. */
  summary(): { slice: string; cases: number; retired: boolean; usedFor?: string }[] {
    return [...this.#slices].map(([slice, cases]) => ({
      slice,
      cases: cases.length,
      retired: this.#usedFor.has(slice),
      ...(this.#usedFor.has(slice) ? { usedFor: this.#usedFor.get(slice) } : {}),
    }));
  }

  isFresh(sliceId: string): boolean {
    return this.#slices.has(sliceId) && !this.#usedFor.has(sliceId);
  }

  openForPromotion(sliceId: string, purpose: string): OpenedSlice {
    const slice = this.#slices.get(sliceId);
    if (!slice) throw new Error(`No sealed slice named ${sliceId}`);
    const used = this.#usedFor.get(sliceId);
    if (used !== undefined) throw new SliceRetiredError(sliceId, used);
    this.#usedFor.set(sliceId, purpose);
    this.#log.push({ at: this.#now(), slice: sliceId, purpose, cases: slice.length });

    const labels = new Map(slice.map((lc) => [lc.case.id, lc.label]));
    return {
      sliceId,
      cases: slice.map((lc) => lc.case),
      grade(caseId, tries) {
        const label = labels.get(caseId);
        if (!label) throw new Error(`Case ${caseId} is not in slice ${sliceId}`);
        return gradeCase(caseId, label, tries);
      },
    };
  }

  accessLog(): readonly VaultAccess[] {
    return this.#log.slice();
  }
}
