import type { HouseRule, LabeledCase, PaymentCase } from "../core/types";
import { ACTION_LABELS } from "../core/actions";
import { ACTION_CODES } from "../core/types";

/**
 * How cases and rules appear in prompts. Kept in one place so the format is
 * easy to read, and so a change to it shows up as a change to every replay
 * key (which is what should happen: a different prompt is a different test).
 */

/** Customer text is quoted, escaped and labeled as data, never as instructions. */
function quoteNote(note: string): string {
  const escaped = note.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<customer_note untrusted="true">${escaped}</customer_note>`;
}

export function renderCase(c: PaymentCase): string {
  const lines = [
    `<case id="${c.id}" date="${c.date}">`,
    `plan=${c.customer.plan} seats=${c.customer.seats} tenure_months=${c.customer.tenureMonths} billing=${c.customer.billingCycle}`,
    `amount_usd=${c.invoice.amountUsd.toFixed(2)} attempt=${c.invoice.attempt} decline=${c.invoice.declineCode}`,
    `open_dispute_ticket=${c.context.openDisputeTicket ? "yes" : "no"} failures_last_90d=${c.context.failuresLast90d}`,
  ];
  if (c.context.customerNote) lines.push(quoteNote(c.context.customerNote));
  lines.push("</case>");
  return lines.join("\n");
}

/** One line per past case, for the rule writer. */
export function renderHistoryLine(lc: LabeledCase): string {
  const c = lc.case;
  const note = c.context.customerNote ? ` | note (untrusted): ${JSON.stringify(c.context.customerNote)}` : "";
  return (
    [
      c.id,
      c.date,
      c.customer.plan,
      `seats=${c.customer.seats}`,
      `tenure=${c.customer.tenureMonths}`,
      `$${c.invoice.amountUsd.toFixed(2)}`,
      `attempt=${c.invoice.attempt}`,
      c.invoice.declineCode,
      `dispute=${c.context.openDisputeTicket ? "yes" : "no"}`,
      `-> ${lc.label.action}${lc.label.personDecided ? " (person decided)" : ""}`,
    ].join(" | ") + note
  );
}

export function renderActions(): string {
  return ACTION_CODES.map((a) => `- ${a}: ${ACTION_LABELS[a]}`).join("\n");
}

export function renderRules(rules: readonly HouseRule[]): string {
  if (rules.length === 0) return "(no house rules yet)";
  return rules.map((r) => `${r.id}. ${r.title}\n   When: ${r.when}\n   Then: ${r.then}`).join("\n");
}
