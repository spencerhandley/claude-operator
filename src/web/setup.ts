import { auditEvents, CONNECTORS, FAILED_PAYMENTS, MAX_GOALS, REFUNDS, WORK_AREAS, type ConnectorId, type GoalId, type WorkArea } from "../onboarding/company";
import { rankAreas, recommend, type ScoredArea } from "../onboarding/recommend";

/**
 * State for the simulated stages around the working demo: setup before it,
 * week 7 and the next area after it. The real pipeline lives in Session; the
 * only things that cross over are the bar and the dollar limit in the signed plan.
 */

export interface SetupState {
  connected: ConnectorId[];
  connecting: ConnectorId | null;
  /** Audit steps played so far. Null before it starts. */
  auditStep: number | null;
  accepted: boolean;
  goals: GoalId[];
  bar: number;
  amountLimitUsd: number;
  signed: { owner: boolean; ceo: boolean };
  week7: { paused: boolean; velocityRule: "open" | "accepted" | "waiting"; refundRule: "open" | "paid" | "account" };
  refundsStarted: boolean;
}

export const INITIAL_SETUP: SetupState = {
  connected: [],
  connecting: null,
  auditStep: null,
  accepted: false,
  goals: ["recover"],
  bar: 0.85,
  amountLimitUsd: 500,
  signed: { owner: false, ceo: false },
  week7: { paused: false, velocityRule: "open", refundRule: "open" },
  refundsStarted: false,
};

export type SetupAction =
  | { type: "connecting"; id: ConnectorId }
  | { type: "connected"; id: ConnectorId }
  | { type: "connect_all" }
  | { type: "disconnect"; id: ConnectorId }
  | { type: "audit_start" }
  | { type: "audit_tick" }
  | { type: "audit_finish" }
  | { type: "accept" }
  | { type: "toggle_goal"; id: GoalId }
  | { type: "set_bar"; bar: number }
  | { type: "set_limit"; usd: number }
  | { type: "sign"; who: "owner" | "ceo" }
  | { type: "reopen_plan" }
  | { type: "week7"; patch: Partial<SetupState["week7"]> }
  | { type: "start_refunds" }
  | { type: "reset" };

/** A changed connection makes everything read from it out of date. */
const stale = (s: SetupState): SetupState => ({ ...s, auditStep: null, accepted: false, signed: { owner: false, ceo: false } });

export function setupReducer(s: SetupState, a: SetupAction): SetupState {
  switch (a.type) {
    case "connecting":
      return { ...s, connecting: a.id };
    case "connected":
      // Ignore a connection that was reset or replaced while it was pending.
      if (s.connecting !== a.id) return s;
      return { ...stale(s), connecting: null, connected: [...s.connected, a.id] };
    case "connect_all":
      return { ...stale(s), connecting: null, connected: CONNECTORS.map((c) => c.id) };
    case "disconnect":
      return { ...stale(s), connected: s.connected.filter((id) => id !== a.id) };
    case "audit_start":
      return { ...s, auditStep: 0 };
    case "audit_tick":
      return s.auditStep === null ? s : { ...s, auditStep: Math.min(s.auditStep + 1, auditLength(s)) };
    case "audit_finish":
      return { ...s, auditStep: auditLength(s) };
    case "accept":
      return { ...s, accepted: true };
    case "toggle_goal":
      if (s.goals.includes(a.id)) return { ...s, goals: s.goals.filter((g) => g !== a.id) };
      return s.goals.length >= MAX_GOALS ? s : { ...s, goals: [...s.goals, a.id] };
    case "set_bar":
      return { ...s, bar: a.bar };
    case "set_limit":
      return { ...s, amountLimitUsd: a.usd };
    case "sign":
      return { ...s, signed: { ...s.signed, [a.who]: true } };
    case "reopen_plan":
      return { ...s, signed: { owner: false, ceo: false } };
    case "week7":
      return { ...s, week7: { ...s.week7, ...a.patch } };
    case "start_refunds":
      return { ...s, refundsStarted: true };
    case "reset":
      return INITIAL_SETUP;
  }
}

export const connectedSet = (s: SetupState): ReadonlySet<ConnectorId> => new Set(s.connected);
const auditLength = (s: SetupState): number => auditEvents(connectedSet(s)).length;
export const canAudit = (s: SetupState): boolean => CONNECTORS.every((c) => !c.required || s.connected.includes(c.id));
export const auditDone = (s: SetupState): boolean => s.auditStep !== null && s.auditStep >= auditLength(s);
export const planSigned = (s: SetupState): boolean => s.signed.owner && s.signed.ceo;

/** Every scored area, best first. */
export const ranking = (s: SetupState): ScoredArea[] => rankAreas(WORK_AREAS, connectedSet(s), s.bar);

/** The same scoring at week 7: failed payments is under way, and refunds agree if the owner settled the rule. */
export function rerank(s: SetupState): { ranked: ScoredArea[]; next: ScoredArea | null } {
  const settled = s.week7.refundRule !== "open";
  const areas = WORK_AREAS.filter((a) => a.id !== FAILED_PAYMENTS).map((a): WorkArea =>
    a.id === REFUNDS && settled ? { ...a, agreement: 0.96, agreementNote: "96% agreement now that the two-currency rule is settled" } : a,
  );
  const ranked = rankAreas(areas, connectedSet(s), s.bar);
  return { ranked, next: recommend(ranked) };
}
