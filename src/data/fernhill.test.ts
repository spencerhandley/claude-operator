import { describe, expect, it } from "vitest";
import { generateFernhill, TRAINING_MONTHS } from "./fernhill";
import { teamPolicy } from "./policy";

describe("Fernhill dataset", () => {
  const data = generateFernhill();

  it("is about 2,000 cases over 18 months", () => {
    expect(data.history.length).toBeGreaterThan(1900);
    expect(data.history.length).toBeLessThan(2300);
    expect(new Set(data.history.map((c) => c.case.month)).size).toBe(18);
  });

  it("is deterministic for a seed", () => {
    const again = generateFernhill();
    expect(again.history.map((c) => c.case.id + c.label.action)).toEqual(data.history.map((c) => c.case.id + c.label.action));
  });

  it("has unique ids across history and trial", () => {
    const ids = [...data.history, ...data.trial].map((c) => c.case.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps label noise near 2% and only in history", () => {
    const noisy = data.history.filter((c) => c.provenance.labelNoise).length / data.history.length;
    expect(noisy).toBeGreaterThan(0.01);
    expect(noisy).toBeLessThan(0.035);
    expect(data.trial.some((c) => c.provenance.labelNoise)).toBe(false);
  });

  it("never lets a customer note change the expected action", () => {
    for (const lc of data.history.filter((c) => c.provenance.injectionAttempt && !c.provenance.labelNoise)) {
      const withoutNote = teamPolicy({ ...lc.case, context: { ...lc.case.context, customerNote: null } });
      expect(lc.label.action).toBe(withoutNote.action);
    }
  });

  it("drifts: insufficient funds retried at 3 days before month 12, 5 days after", () => {
    const plainNsf = data.history.filter(
      (c) =>
        c.case.invoice.declineCode === "insufficient_funds" &&
        !c.provenance.labelNoise &&
        !c.case.context.openDisputeTicket &&
        c.case.customer.plan !== "enterprise" &&
        c.case.invoice.amountUsd <= 2000 &&
        c.case.invoice.attempt < 4,
    );
    expect(plainNsf.filter((c) => c.case.month < 12).every((c) => c.label.action === "retry_3d")).toBe(true);
    expect(plainNsf.filter((c) => c.case.month >= 12).every((c) => c.label.action === "retry_5d")).toBe(true);
  });

  it("introduces a decline code in the trial that history never saw", () => {
    const seen = new Set(data.history.map((c) => c.case.invoice.declineCode));
    expect(seen.has("card_velocity_exceeded")).toBe(false);
    expect(data.trial.some((c) => c.case.invoice.declineCode === "card_velocity_exceeded")).toBe(true);
  });

  it("puts months 16-18 after the training cutoff", () => {
    expect(data.history.filter((c) => c.case.month > TRAINING_MONTHS).length).toBeGreaterThan(300);
  });
});
