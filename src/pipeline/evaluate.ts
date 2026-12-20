import { chunk, mulberry32, seedFrom, shuffled } from "../core/rng";
import type { CaseResult } from "../core/grading";
import type { Decision, HouseRule, PaymentCase } from "../core/types";
import { decideBatch, type AgentDeps } from "../agent/agent";
import type { StepId } from "../model/types";
import { mapPool } from "./pool";

export const BATCH_SIZE = 25;

export interface RepeatedRunOptions {
  step: StepId;
  /** Names the case set; with the try number it seeds each try's order. */
  setId: string;
  tries: number;
  batchSize?: number;
  concurrency?: number;
  onProgress?: (done: number, total: number) => void;
}

/** How many model calls a repeated run makes, for the estimate shown before it starts. */
export function plannedCalls(cases: number, tries: number, batchSize = BATCH_SIZE): number {
  return tries * Math.ceil(cases / batchSize);
}

/**
 * Ask about every case `tries` times. Each try shuffles the cases into new
 * batches with a seed, so a case is judged next to different neighbors each
 * time: consistency has to come from the rules, not from a lucky batch.
 * The seed depends only on the case set and the try, so two rule sets are
 * compared on identical batches.
 */
export async function runRepeated(
  cases: readonly PaymentCase[],
  rules: readonly HouseRule[],
  grade: (caseId: string, tries: Decision[]) => CaseResult,
  deps: AgentDeps,
  opts: RepeatedRunOptions,
): Promise<CaseResult[]> {
  const size = opts.batchSize ?? BATCH_SIZE;
  const jobs = Array.from({ length: opts.tries }, (_, t) => {
    const order = shuffled(mulberry32(seedFrom(`${opts.setId}|try ${t}`)), cases);
    return chunk(order, size).map((batch) => ({ t, batch }));
  }).flat();

  let done = 0;
  opts.onProgress?.(0, jobs.length);
  const answered = await mapPool(
    jobs,
    opts.concurrency ?? 6,
    async ({ t, batch }) => {
      const decisions = await decideBatch(batch, rules, opts.step, t, deps);
      opts.onProgress?.(++done, jobs.length);
      return { t, decisions };
    },
    deps.signal,
  );

  const byCase = new Map<string, Decision[]>(cases.map((c) => [c.id, new Array<Decision>(opts.tries)]));
  for (const { t, decisions } of answered) {
    for (const d of decisions) {
      const slot = byCase.get(d.caseId);
      if (slot) slot[t] = d;
    }
  }
  return cases.map((c) => grade(c.id, byCase.get(c.id) ?? []));
}
