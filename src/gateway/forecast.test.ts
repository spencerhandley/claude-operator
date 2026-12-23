import { describe, expect, it } from "vitest";
import type { CaseResult } from "../core/grading";
import type { AreaPolicy } from "../core/ladder";
import type { ActionCode, PaymentCase } from "../core/types";
import { forecastMonth } from "./forecast";

const area: AreaPolicy = { id: "a", name: "Failed payments", owner: "Dana", step: "handles", tier: "customer_or_money", bar: 0.85, amountLimitUsd: 500 };

const payment = (id: string, amountUsd: number, plan: PaymentCase["customer"]["plan"] = "team"): PaymentCase => ({
  id, month: 16, date: "2026-08-01",
  customer: { accountId: id, plan, seats: 5, tenureMonths: 10, billingCycle: "monthly" },
  invoice: { amountUsd, attempt: 1, declineCode: "insufficient_funds" },
  context: { openDisputeTicket: false, failuresLast90d: 1, customerNote: null },
});

const result = (caseId: string, actions: ActionCode[]): CaseResult => ({
  caseId, correct: actions.length, expected: { action: actions[0]!, personDecided: false },
  tries: actions.map((action) => ({ caseId, action, reason: "", flaggedNote: false })),
});

const cases = new Map([payment("small", 90), payment("large", 900), payment("asked", 90), payment("ent", 90, "enterprise")].map((c) => [c.id, c]));
const results = [
  result("small", ["retry_5d", "retry_5d"]),
  result("large", ["retry_5d", "retry_5d"]),
  result("asked", ["escalate", "escalate"]),
  result("ent", ["retry_5d", "retry_5d"]),
];

describe("forecastMonth", () => {
  it("splits a month by what the gateway would do, and refused actions go to a person", () => {
    expect(forecastMonth(area, results, (id) => cases.get(id), 1)).toEqual({ payments: 4, alone: 1, approval: 1, person: 2 });
  });

  it("has nothing run alone while the area only drafts", () => {
    const f = forecastMonth({ ...area, step: "drafts" }, results, (id) => cases.get(id), 1);
    expect(f).toEqual({ payments: 4, alone: 0, approval: 2, person: 2 });
  });

  it("averages over tries and months, and the parts still add up", () => {
    const many = Array.from({ length: 10 }, () => results).flat();
    const f = forecastMonth(area, many, (id) => cases.get(id), 3);
    expect(f.payments).toBe(13);
    expect(f.alone + f.approval + f.person).toBe(f.payments);
  });
});
