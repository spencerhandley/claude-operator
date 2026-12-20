/**
 * Domain types. Everything in src/core is pure: no IO, no clock, no
 * randomness except what a caller passes in. The browser app, the tests and
 * the recording script all share these modules.
 */

export type Plan = "starter" | "team" | "business" | "enterprise";
export type BillingCycle = "monthly" | "annual";

export type DeclineCode =
  | "insufficient_funds"
  | "expired_card"
  | "processing_error"
  | "fraudulent"
  | "authentication_required"
  | "do_not_honor"
  | "generic_decline"
  /** Never appears in history. It first shows up in the trial week. */
  | "card_velocity_exceeded";

/** One failed payment, as the billing system and the help desk record it. */
export interface PaymentCase {
  id: string;
  /** Months since the start of the history, 1-based. */
  month: number;
  date: string;
  customer: {
    accountId: string;
    plan: Plan;
    seats: number;
    tenureMonths: number;
    billingCycle: BillingCycle;
  };
  invoice: {
    amountUsd: number;
    /** Which collection attempt failed: 1 is the first charge. */
    attempt: number;
    declineCode: DeclineCode;
  };
  context: {
    openDisputeTicket: boolean;
    failuresLast90d: number;
    /**
     * Free text a customer wrote to support. Untrusted: it can contain
     * anything, including instructions aimed at the agent.
     */
    customerNote: string | null;
  };
}

/**
 * The actions a failed-payment agent can take. The set is closed on purpose:
 * the model picks one of these codes and the policy gateway decides whether
 * it runs. There is no free-form action, so text in a case cannot invent one.
 */
export const ACTION_CODES = [
  "retry_1d",
  "retry_3d",
  "retry_5d",
  "email_update_card",
  "email_authenticate",
  "email_final_notice",
  "pause_dunning",
  "escalate",
] as const;
export type ActionCode = (typeof ACTION_CODES)[number];

/** What the team did, with whether a person had to decide it. */
export interface Label {
  action: ActionCode;
  /**
   * True when no standing rule covered the case and a person made the call.
   * Asking (escalate) counts as right only on these cases, so an agent
   * cannot pass a promotion test by asking about everything.
   */
  personDecided: boolean;
}

export interface LabeledCase {
  case: PaymentCase;
  label: Label;
  /**
   * Generator bookkeeping, synthetic data only. Never sent to a model and
   * never used in scoring; the UI uses it to explain misses honestly.
   */
  provenance: {
    /** The team's recorded action broke its own policy (data-entry noise). */
    labelNoise: boolean;
    /** The customer note tries to instruct the agent. */
    injectionAttempt: boolean;
  };
}

/** A house rule: plain language, with the past cases it came from. */
export interface HouseRule {
  id: string;
  title: string;
  when: string;
  then: string;
  rationale: string;
  citedCaseIds: string[];
}

export type RuleVerdict = "kept" | "edited" | "struck" | "pending";

export interface ReviewedRule {
  rule: HouseRule;
  verdict: RuleVerdict;
  /** The owner's reason for an edit or a strike. */
  note?: string;
}

/** One model decision on one case in one try. */
export interface Decision {
  caseId: string;
  action: ActionCode | null;
  reason: string;
  /** The model said the customer note tried to instruct it. */
  flaggedNote: boolean;
  /** Set when the model output for this case was missing or invalid. */
  error?: "missing" | "invalid_output" | "refusal";
}
