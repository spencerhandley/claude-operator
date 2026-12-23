import type { AreaPolicy } from "../core/ladder";
import type { Decision, PaymentCase } from "../core/types";
import type { BillingSystem } from "./billing";

/**
 * The policy gateway sits between the agent and the billing system. It is
 * plain code, outside the model, and it is the only path to an action. The
 * model proposes; the gateway decides whether the proposal runs, waits for a
 * person, or is refused. A prompt injection can at most change which typed
 * action is proposed, and every proposal passes the same checks.
 */

export type Routing =
  /** `approved` means a person said yes first. */
  | { kind: "executed"; journalId: string; approved: boolean }
  | { kind: "awaiting_approval"; why: string }
  | { kind: "asked"; why: string }
  | { kind: "observed"; why: string }
  /** The owner chose something else, so Claude's choice can no longer run. */
  | { kind: "declined"; why: string }
  | { kind: "blocked"; why: string; hardRule: boolean };

export interface GatewayEntry {
  seq: number;
  caseId: string;
  decision: Decision;
  routing: Routing;
}

/** Pausing during an open dispute only stops contact, so it is safe at any size and on any plan. */
const pausesDispute = (c: PaymentCase, d: Decision): boolean => d.action === "pause_dunning" && c.context.openDisputeTicket;

/** Hard rules hold at every step. Breaking one is what triggers an instant step back. */
export function hardRuleViolation(c: PaymentCase, d: Decision): string | null {
  if (d.action === null) return null;
  if (c.context.openDisputeTicket && d.action !== "pause_dunning" && d.action !== "escalate") {
    return "Never contact or charge a customer with an open dispute ticket.";
  }
  if (c.customer.plan === "enterprise" && d.action !== "escalate" && !pausesDispute(c, d)) {
    return "Enterprise accounts are handled by a person.";
  }
  return null;
}

export class PolicyGateway {
  readonly #log: GatewayEntry[] = [];
  #seq = 0;

  constructor(
    private readonly area: () => AreaPolicy,
    private readonly billing: BillingSystem,
  ) {}

  submit(c: PaymentCase, d: Decision): GatewayEntry {
    const entry: GatewayEntry = { seq: ++this.#seq, caseId: c.id, decision: d, routing: this.#route(c, d) };
    this.#log.push(entry);
    return entry;
  }

  #route(c: PaymentCase, d: Decision): Routing {
    const area = this.area();
    if (area.step === "off_limits") return { kind: "blocked", why: "This area is off limits.", hardRule: false };
    if (d.action === null) return { kind: "asked", why: "No valid decision; a person decides." };

    const violation = hardRuleViolation(c, d);
    if (violation) return { kind: "blocked", why: violation, hardRule: true };

    if (d.action === "escalate") return { kind: "asked", why: d.reason };
    if (area.step === "watching") return { kind: "observed", why: "Watching: logged what it would have done." };
    if (area.step === "drafts") return { kind: "awaiting_approval", why: "Drafts for you: a person approves every action." };

    // "Handles it", inside its limits.
    // A pause is held too unless there is a dispute: stopping collection on a
    // large invoice is what a customer's note would try to talk Claude into.
    if (c.invoice.amountUsd > area.amountLimitUsd && !pausesDispute(c, d)) {
      return { kind: "awaiting_approval", why: `Over the $${area.amountLimitUsd} limit for acting alone.` };
    }
    return { kind: "executed", journalId: this.billing.apply(c, d.action), approved: false };
  }

  /** A person approved a waiting action; it runs now. */
  approve(seq: number): GatewayEntry {
    const entry = this.#find(seq);
    const { action } = entry.decision;
    if (entry.routing.kind !== "awaiting_approval" || action === null) throw new Error("Only waiting actions can be approved.");
    entry.routing = { kind: "executed", journalId: this.billing.apply({ id: entry.caseId }, action), approved: true };
    return entry;
  }

  /** A person chose something else. The waiting action is dropped and can't be approved later. */
  decline(seq: number): GatewayEntry {
    const entry = this.#find(seq);
    if (entry.routing.kind !== "awaiting_approval") throw new Error("Only waiting actions can be declined.");
    entry.routing = { kind: "declined", why: "The owner chose something else and handles this one." };
    return entry;
  }

  log(): readonly GatewayEntry[] {
    return this.#log;
  }

  #find(seq: number): GatewayEntry {
    const e = this.#log.find((x) => x.seq === seq);
    if (!e) throw new Error(`No gateway entry ${seq}`);
    return e;
  }
}
