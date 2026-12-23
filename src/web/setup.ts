import { auditEvents, CONNECTORS, FAILED_PAYMENTS, REFUNDS, WORK_AREAS, type ConnectorId, type WorkArea } from "../onboarding/company";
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
  /** The owner passed the urgent security gaps to engineering. */
  gapsSent: boolean;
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
  gapsSent: false,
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
  | { type: "send_gaps" }
  | { type: "fill"; upTo: number }
  | { type: "set_bar"; bar: number }
  | { type: "set_limit"; usd: number }
  | { type: "sign"; who: "owner" | "ceo" }
  | { type: "reopen_plan" }
  | { type: "week7"; patch: Partial<SetupState["week7"]> }
  | { type: "start_refunds" }
  | { type: "reset" };

/** A changed connection makes the audit out of date. A plan both people signed still stands. */
const stale = (s: SetupState): SetupState =>
  planSigned(s) ? { ...s, auditStep: null } : { ...s, auditStep: null, accepted: false, signed: { owner: false, ceo: false } };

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
    case "send_gaps":
      return { ...s, gapsSent: true };
    case "fill": {
      // Completes the steps before this one, and keeps whatever the visitor already chose.
      const connected = canAudit(s) ? s.connected : CONNECTORS.map((c) => c.id);
      const next = { ...s, connecting: null, connected };
      if (a.upTo > 2) next.auditStep = auditLength(next);
      if (a.upTo > 4) next.accepted = true;
      if (a.upTo > 5) next.signed = { owner: true, ceo: true };
      if (a.upTo > 8) next.gapsSent = true;
      return next;
    }
    case "set_bar":
      return { ...s, bar: a.bar };
    case "set_limit":
      return { ...s, amountLimitUsd: a.usd };
    case "sign":
      // An approval that arrives after a reset or a reopened plan approves nothing.
      if (a.who === "ceo" && !s.signed.owner) return s;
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
