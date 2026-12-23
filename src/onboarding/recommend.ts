import type { RiskTier } from "../core/ladder";
import { wilsonLowerBound } from "../core/stats";
import type { ConnectorId, WorkArea } from "./company";

/**
 * Where to start: four checks on each area the audit found. The areas are
 * simulated, but the checks are real code, so disconnecting a service or
 * settling a rule changes the recommendation.
 */

export const SEALED_MONTHS = 3;
/** An area whose past answers agree less often than this has no answer key to grade against. */
export const MIN_AGREEMENT = 0.9;
/** How good an agent we assume when asking whether the sealed set is big enough. */
const ASSUMED_PASS = 0.95;

export type CheckId = "volume" | "agreement" | "actions" | "result";

export interface Check {
  id: CheckId;
  pass: boolean;
  detail: string;
}

export interface ScoredArea {
  area: WorkArea;
  /** Services the area needs that are not connected. Non-empty means it was not scored. */
  missing: ConnectorId[];
  checks: Check[];
  passed: number;
}

/** Could an agent that is right on 95% of cases clear the owner's bar with this many sealed cases? */
export function sealedSetIsBigEnough(cases: number, bar: number): boolean {
  if (cases <= 0) return false;
  return wilsonLowerBound(Math.floor(cases * ASSUMED_PASS), cases) >= bar;
}

export function scoreArea(area: WorkArea, connected: ReadonlySet<ConnectorId>, bar: number): ScoredArea {
  const missing = area.needs.filter((id) => !connected.has(id));
  if (missing.length > 0) return { area, missing, checks: [], passed: 0 };
  const big = sealedSetIsBigEnough(area.sealedCases, bar);
  const checks: Check[] = [
    {
      id: "volume",
      pass: big,
      detail: `${area.sealedCases.toLocaleString("en-US")} cases in the last ${SEALED_MONTHS} months${big ? "" : ", too few for a fair test"}`,
    },
    { id: "agreement", pass: area.agreement >= MIN_AGREEMENT, detail: area.agreementNote },
    { id: "actions", pass: area.actions !== null, detail: area.actions ?? "Open-ended work, with no short list of choices" },
    { id: "result", pass: area.result !== null, detail: area.result ?? "No clear result to measure" },
  ];
  return { area, missing, checks, passed: checks.filter((c) => c.pass).length };
}

/** Most checks passed first, then the most sealed cases. Unread areas go last. */
export function rankAreas(areas: readonly WorkArea[], connected: ReadonlySet<ConnectorId>, bar: number): ScoredArea[] {
  return areas
    .map((a) => scoreArea(a, connected, bar))
    .sort((a, b) => Number(a.missing.length > 0) - Number(b.missing.length > 0) || b.passed - a.passed || b.area.sealedCases - a.area.sealedCases);
}

/** The area to start with, or null when nothing passes all four checks. */
export function recommend(ranked: readonly ScoredArea[]): ScoredArea | null {
  const first = ranked[0];
  return first && first.missing.length === 0 && first.checks.every((c) => c.pass) ? first : null;
}

export const ASK_TIER_LABEL: Record<RiskTier, string> = {
  one_click_undo: "One click undoes a mistake",
  customer_or_money: "A mistake reaches a customer or moves money",
  code_or_data: "A mistake changes code or data",
};

export interface HoldoutRead {
  handledRate: number;
  heldOutRate: number;
  difference: number;
  low: number;
  high: number;
  /** The 95% interval excludes zero. */
  callable: boolean;
  /** More weeks at this pace until the same gap would just exclude zero. A gap this size has about even odds of being called by then. */
  weeksToGo: number;
}

/** Difference in recovery rate against the holdout, with a normal 95% interval. */
export function readHoldout(h: { handled: number; handledRecovered: number; heldOut: number; heldOutRecovered: number; weeks: number }): HoldoutRead {
  const p = h.handledRecovered / h.handled;
  const q = h.heldOutRecovered / h.heldOut;
  const half = 1.96 * Math.sqrt((p * (1 - p)) / h.handled + (q * (1 - q)) / h.heldOut);
  const difference = p - q;
  const weeksNeeded = difference === 0 ? Infinity : h.weeks * (half / difference) ** 2;
  return {
    handledRate: p,
    heldOutRate: q,
    difference,
    low: difference - half,
    high: difference + half,
    callable: Math.abs(difference) > half,
    weeksToGo: Math.max(0, Math.ceil(weeksNeeded - h.weeks)),
  };
}
