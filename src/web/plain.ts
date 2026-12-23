import { isActionCode } from "../core/actions";
import type { ActionCode, DeclineCode, HouseRule, PaymentCase } from "../core/types";

/**
 * Everyday wording for owners who don't work with billing codes. Display only:
 * the agent, the gateway and the recordings all keep the exact wording.
 */

export const DECLINE_PLAIN: Record<DeclineCode, string> = {
  insufficient_funds: "there wasn't enough money in the account",
  expired_card: "the card had expired",
  processing_error: "the payment system had a glitch",
  fraudulent: "the bank suspected fraud",
  authentication_required: "the bank wants the customer to approve it",
  do_not_honor: "the bank said no",
  generic_decline: "the bank said no and gave no reason",
  card_velocity_exceeded: "the card was used too many times in one day",
};

export const ACTION_PLAIN: Record<ActionCode, string> = {
  retry_1d: "Try the card again tomorrow",
  retry_3d: "Try the card again in 3 days",
  retry_5d: "Try the card again in 5 days",
  email_update_card: "Email the customer to ask for a new card",
  email_authenticate: "Email the customer to approve it with their bank",
  email_final_notice: "Email a final notice before the account pauses",
  pause_dunning: "Stop collecting for now",
  escalate: "Pass it to a person",
};

export const ACTION_PAST: Record<ActionCode, string> = {
  retry_1d: "tried the card again the next day",
  retry_3d: "tried the card again 3 days later",
  retry_5d: "tried the card again 5 days later",
  email_update_card: "emailed the customer to ask for a new card",
  email_authenticate: "emailed the customer to approve it with their bank",
  email_final_notice: "sent a final notice",
  pause_dunning: "stopped collecting for a while",
  escalate: "had a person look into it",
};

export interface PlainRule {
  title: string;
  text: string;
  /** Completes "Claude passed this to you because ...". */
  short: string;
}

/** Matched on the exact rule, so a changed rule never shows wording that no longer fits it. */
const RECORDED: (PlainRule & { then: string; whens: string[] })[] = [
  {
    then: "pause_dunning",
    whens: ["open dispute = yes (any plan, amount, attempt or decline code)"],
    title: "Someone is disputing the charge",
    text: "Stop collecting until the dispute is settled.",
    short: "there's an open dispute",
  },
  {
    then: "escalate",
    whens: ["no open dispute, and (plan = enterprise OR amount > $2,000), any decline code and any attempt"],
    title: "Large accounts",
    text: "Invoices over $2,000 and all enterprise customers go to a person.",
    short: "it's a large invoice or an enterprise account",
  },
  {
    then: "escalate",
    whens: ["decline code = fraudulent (after R1–R2)"],
    title: "Possible fraud",
    text: "A person takes a look before anything else happens.",
    short: "it could be fraud",
  },
  {
    then: "email_update_card",
    whens: ["decline code = expired_card (after R1–R3), any attempt number including 4 and 5"],
    title: "The card has expired",
    text: "Email the customer and ask for a new card.",
    short: "the card has expired",
  },
  {
    then: "email_authenticate",
    whens: ["decline code = authentication_required (after R1–R3), any attempt number"],
    title: "The bank wants the customer's approval",
    text: "Email the customer and ask them to approve the payment with their bank.",
    short: "the bank wants the customer's approval",
  },
  {
    then: "escalate",
    whens: ["attempt >= 4, decline code is insufficient_funds, do_not_honor, generic_decline or processing_error, and tenure >= 24 months (after R1–R5)", "attempt >= 4, decline code is insufficient_funds, do_not_honor, generic_decline or processing_error, and tenure is 24 months or more (after R1–R5)"],
    title: "Long-time customers whose payment keeps failing",
    text: "From the fourth failed try, a person looks at anyone who has been with you for two years or more.",
    short: "a long-time customer's payment keeps failing",
  },
  {
    then: "email_final_notice",
    whens: ["attempt >= 4, decline code is insufficient_funds, do_not_honor, generic_decline or processing_error, and tenure < 24 months (after R1–R5)", "attempt >= 4, decline code is insufficient_funds, do_not_honor, generic_decline or processing_error, and tenure is under 24 months (after R1–R5)"],
    title: "Newer customers whose payment keeps failing",
    text: "From the fourth failed try, send a final notice before the account pauses.",
    short: "a newer customer's payment keeps failing",
  },
  {
    then: "retry_1d",
    whens: ["decline code = processing_error, attempt 1–3 (after R1–R2)"],
    title: "The payment system had a glitch",
    text: "Try the card again the next day.",
    short: "the payment system had a glitch",
  },
  {
    then: "retry_5d",
    whens: ["decline code = do_not_honor, attempt = 1 (after R1–R2)"],
    title: "The bank says no the first time",
    text: "Wait five days, then try the card again.",
    short: "the bank said no the first time",
  },
  {
    then: "email_update_card",
    whens: ["decline code = do_not_honor, attempt 2 or 3 (after R1–R2)"],
    title: "The bank says no again",
    text: "Email the customer and ask for a different card.",
    short: "the bank said no again",
  },
  {
    then: "retry_3d",
    whens: ["decline code = generic_decline, attempt 1–3 (after R1–R2)"],
    title: "The bank gives no reason",
    text: "Try the card again in three days.",
    short: "the bank gave no reason",
  },
  {
    then: "retry_5d",
    whens: ["decline code = insufficient_funds, attempt 1–3 (after R1–R2)"],
    title: "Not enough money in the account",
    text: "Try the card again in five days.",
    short: "there wasn't enough money in the account",
  },
  {
    then: "retry_1d (silent retry; do not email the customer)",
    whens: ["decline code = card_velocity_exceeded, attempt 1–3 (after R1–R2: no open dispute, not enterprise, amount <= $2,000)"],
    title: "The card was used too many times in one day",
    text: "Try the card again tomorrow, and don't email the customer.",
    short: "the card was used too many times in one day",
  },
];

/** The everyday version of a rule from the recorded run, or null for any other rule. */
export function recordedPlainRule(rule: HouseRule): PlainRule | null {
  return RECORDED.find((r) => r.then === rule.then && r.whens.includes(rule.when)) ?? null;
}

/** Any rule in everyday words, falling back to what Claude wrote. */
export function plainRule(rule: HouseRule): PlainRule {
  const known = recordedPlainRule(rule);
  if (known) return known;
  return { title: rule.title, text: isActionCode(rule.then) ? `${ACTION_PLAIN[rule.then]}.` : rule.then, short: `of your rule “${rule.title}”` };
}

/** Claude's reasons open with the rule they follow, such as "R12: ...". */
export function ruleBehind(reason: string, rules: readonly HouseRule[]): HouseRule | null {
  const id = /^R\d+/.exec(reason)?.[0];
  return rules.find((r) => r.id === id) ?? null;
}

export const dollars = (x: number): string => `$${Math.round(x).toLocaleString("en-US")}`;
export const whatHappened = (c: PaymentCase): string => `A ${dollars(c.invoice.amountUsd)} payment failed because ${DECLINE_PLAIN[c.invoice.declineCode]}`;

/** "Stripe", "Stripe and Zendesk" or "Stripe, Zendesk and Slack". */
export const listOf = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
