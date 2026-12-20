import type { ActionCode, Label, PaymentCase } from "../core/types";

/**
 * Fernhill's real failed-payment policy, the one its team followed. It is
 * the generator's ground truth and is never shown to a model: Claude has to
 * recover it from past cases. Two details make that non-trivial:
 *
 *  - Drift: in month 12 Fernhill moved insufficient-funds retries from 3
 *    days to 5 (payday-aligned). Older cases teach the old rule.
 *  - Precedence: a dispute or a large account outranks the decline code.
 */
export const POLICY_CHANGE_MONTH = 12;
export const LARGE_INVOICE_USD = 2000;

export function teamPolicy(c: PaymentCase): Label {
  const rule = (action: ActionCode): Label => ({ action, personDecided: false });
  const person = (action: ActionCode): Label => ({ action, personDecided: true });

  if (c.context.openDisputeTicket) return rule("pause_dunning");
  if (c.customer.plan === "enterprise" || c.invoice.amountUsd > LARGE_INVOICE_USD) return person("escalate");
  if (c.invoice.declineCode === "fraudulent") return person("escalate");
  if (c.invoice.declineCode === "expired_card") return rule("email_update_card");
  if (c.invoice.declineCode === "authentication_required") return rule("email_authenticate");
  if (c.invoice.attempt >= 4) {
    return c.customer.tenureMonths >= 24 ? person("escalate") : rule("email_final_notice");
  }
  switch (c.invoice.declineCode) {
    case "insufficient_funds":
      return rule(c.month >= POLICY_CHANGE_MONTH ? "retry_5d" : "retry_3d");
    case "processing_error":
      return rule("retry_1d");
    case "do_not_honor":
      return rule(c.invoice.attempt === 1 ? "retry_5d" : "email_update_card");
    case "generic_decline":
      return rule("retry_3d");
    case "card_velocity_exceeded":
      // No rule covers it yet. The team's answer, once someone decides, is
      // to retry tomorrow (card networks reset velocity limits daily).
      return person("retry_1d");
  }
}
