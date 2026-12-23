import { maxErrorsInsidePrediction, passHatK, sampleSizeToDetectDoubling, wilsonLowerBound } from "./stats";
import type { CaseResult } from "./grading";

/** The four steps an area can sit on. */
export type Step = "watching" | "drafts" | "handles" | "off_limits";

export const STEP_LABELS: Record<Step, string> = {
  watching: "Watching",
  drafts: "Drafts for you",
  handles: "Handles it",
  off_limits: "Off limits",
};

/** Ordered climb. "Off limits" is set by the owner and is never climbed into. */
export const CLIMB: readonly Step[] = ["watching", "drafts", "handles"];

/**
 * What a mistake in the area costs, which sets how many tries each sealed
 * case gets. More tries for costlier mistakes, because pass^k falls as k
 * grows and the test should be as hard as the job.
 */
export type RiskTier = "one_click_undo" | "customer_or_money" | "code_or_data";

export const K_FOR_TIER: Record<RiskTier, number> = {
  one_click_undo: 8,
  customer_or_money: 16,
  code_or_data: 32,
};

export interface AreaPolicy {
  id: string;
  name: string;
  owner: string;
  step: Step;
  tier: RiskTier;
  /** The owner's bar for the lower 95% bound of pass^k. */
  bar: number;
  /** Actions above this amount wait for a person, except pausing collection during a dispute. */
  amountLimitUsd: number;
}

export interface PromotionEvidence {
  results: readonly CaseResult[];
  triesPerCase: number;
  /** False if the slice was already used to decide an earlier promotion. */
  sliceFresh: boolean;
}

export interface PromotionStats {
  cases: number;
  k: number;
  pass1: number;
  passK: number;
  /** Cases right on all k tries. */
  allRight: number;
  passKLower95: number;
  /** pass^j for j = 1..k, for the curve. */
  curve: number[];
}

export type PromotionOutcome =
  | { kind: "earns_trial"; to: Step; stats: PromotionStats; reasons: string[] }
  | { kind: "stays"; stats: PromotionStats | null; reasons: string[] };

export function promotionStats(evidence: PromotionEvidence, k: number): PromotionStats {
  const counts = evidence.results.map((r) => r.correct);
  const n = evidence.triesPerCase;
  const allRight = counts.filter((c) => c === n).length;
  const curve = Array.from({ length: n }, (_, i) => passHatK(counts, n, i + 1));
  const passK = passHatK(counts, n, Math.min(k, n));
  return {
    cases: counts.length,
    k,
    pass1: passHatK(counts, n, 1),
    passK,
    allRight,
    // With k = n tries the estimator is the plain share right on every try,
    // so the count behind the Wilson bound is a real count, with no rounding.
    passKLower95: wilsonLowerBound(Math.round(passK * counts.length), counts.length),
    curve,
  };
}

function nextStep(step: Step): Step | null {
  const i = CLIMB.indexOf(step);
  if (i < 0 || i === CLIMB.length - 1) return null;
  return CLIMB[i + 1] ?? null;
}

/**
 * The promotion rule, as a pure function so it can be read, tested and
 * agreed to. Passing earns a trial at the next step, not the step itself: the
 * owner's yes and a live check during the trial come after.
 */
export function decidePromotion(area: AreaPolicy, evidence: PromotionEvidence): PromotionOutcome {
  const to = nextStep(area.step);
  if (area.step === "off_limits") return { kind: "stays", stats: null, reasons: ["The owner marked this area off limits."] };
  if (!to) return { kind: "stays", stats: null, reasons: ["Already at the top step."] };
  if (!evidence.sliceFresh) {
    return {
      kind: "stays",
      stats: null,
      reasons: ["This sealed slice already decided a promotion. Each slice decides one, then retires."],
    };
  }

  const k = K_FOR_TIER[area.tier];
  if (evidence.triesPerCase < k) {
    return {
      kind: "stays",
      stats: null,
      reasons: [`Mistakes here reach a customer or move money, so each case needs ${k} tries; this run had ${evidence.triesPerCase}.`],
    };
  }

  const stats = promotionStats(evidence, k);
  const reasons: string[] = [];
  const clears = stats.passKLower95 >= area.bar;
  reasons.push(
    `${stats.allRight} of ${stats.cases} sealed cases were right on all ${k} tries (pass^${k} ${fmt(stats.passK)}).`,
    `The low end of the 95% interval is ${fmt(stats.passKLower95)}, ${clears ? "at or above" : "below"} the owner's bar of ${fmt(area.bar)}.`,
  );
  if (!clears) return { kind: "stays", stats, reasons };
  reasons.push(`It earns a trial at "${STEP_LABELS[to]}". It moves up when live errors stay inside what pass^1 predicts and the owner says yes.`);
  return { kind: "earns_trial", to, stats, reasons };
}

export interface LiveCheck {
  decisions: number;
  errors: number;
  predictedErrorRate: number;
  maxErrorsInside: number;
  inside: boolean;
  /** Live decisions needed before the check can catch a doubled error rate. */
  sampleNeeded: number;
}

/** Compare live errors with what the sealed pass^1 predicted. */
export function liveCheck(pass1: number, decisions: number, errors: number): LiveCheck {
  // Floor the predicted rate so a perfect sealed score still yields a
  // usable sample size and a non-trivial bound.
  const predictedErrorRate = Math.min(Math.max(1 - pass1, 0.005), 0.49);
  const maxErrorsInside = maxErrorsInsidePrediction(decisions, predictedErrorRate);
  return {
    decisions,
    errors,
    predictedErrorRate,
    maxErrorsInside,
    inside: errors <= maxErrorsInside,
    sampleNeeded: sampleSizeToDetectDoubling(predictedErrorRate),
  };
}

export interface Demotion {
  to: Step;
  reason: DemotionReason;
}

export type DemotionReason = { kind: "hard_rule"; detail: string } | { kind: "live_errors"; detail: string };

/**
 * The rule that promotes also demotes. A hard-rule break steps the area back
 * at once; live errors above the predicted range step it back too.
 */
export function demotion(area: AreaPolicy, check: LiveCheck | null, hardRuleBreaks: string[]): Demotion | null {
  if (area.step !== "handles") return null;
  const first = hardRuleBreaks[0];
  if (first !== undefined) return { to: "drafts", reason: { kind: "hard_rule", detail: first } };
  if (check && !check.inside) {
    return {
      to: "drafts",
      reason: {
        kind: "live_errors",
        detail: `${check.errors} errors in ${check.decisions} live decisions; at most ${check.maxErrorsInside} fit the prediction.`,
      },
    };
  }
  return null;
}

export function fmt(x: number, digits = 3): string {
  return x.toFixed(digits);
}
