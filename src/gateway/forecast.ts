import type { CaseResult } from "../core/grading";
import type { AreaPolicy } from "../core/ladder";
import type { PaymentCase } from "../core/types";
import { FakeBilling } from "./billing";
import { PolicyGateway } from "./gateway";

/** A typical month at a given step, in payments. The three parts add up to `payments`. */
export interface MonthForecast {
  payments: number;
  /** Claude acts without asking. */
  alone: number;
  /** Claude picks the action and waits for a yes. */
  approval: number;
  /** A person decides: Claude asked, or the gateway refused. */
  person: number;
}

/**
 * What a month would look like, read off the test. Every tested decision goes
 * through the real gateway against a throwaway billing system, so the
 * forecast follows the same limits and hard rules the live area will.
 */
export function forecastMonth(area: AreaPolicy, results: readonly CaseResult[], caseById: (id: string) => PaymentCase | undefined, months: number): MonthForecast {
  const tries = results[0]?.tries.length ?? 0;
  const gateway = new PolicyGateway(() => area, new FakeBilling());
  let alone = 0;
  let approval = 0;
  for (const r of results) {
    const c = caseById(r.caseId);
    if (!c) continue;
    for (const d of r.tries) {
      const { kind } = gateway.submit(c, d).routing;
      if (kind === "executed") alone++;
      else if (kind === "awaiting_approval") approval++;
    }
  }
  const perMonth = (n: number) => (tries === 0 ? 0 : n / tries / months);
  const payments = Math.round(results.length / months);
  const a = Math.round(perMonth(alone));
  const w = Math.min(Math.round(perMonth(approval)), payments - a);
  return { payments, alone: a, approval: w, person: payments - a - w };
}
