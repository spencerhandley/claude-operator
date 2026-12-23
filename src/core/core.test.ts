import { describe, expect, it } from "vitest";
import { maxErrorsInsidePrediction, passAtK, passHatK, sampleSizeToDetectDoubling, wilsonLowerBound } from "./stats";
import { decidePromotion, K_FOR_TIER, liveCheck, demotion, type AreaPolicy } from "./ladder";
import { isCorrect, type CaseResult } from "./grading";
import { checkEvidence, evidenceIsClean } from "./evidence";
import { chunk, mulberry32, shuffled } from "./rng";

describe("stats", () => {
  it("matches the proposal's worked example: 48 of 50 has a Wilson lower bound of about 0.87", () => {
    expect(wilsonLowerBound(48, 50)).toBeCloseTo(0.8654, 3);
  });

  it("keeps Wilson bounds inside [0, 1] at the edges", () => {
    expect(wilsonLowerBound(0, 10)).toBe(0);
    expect(wilsonLowerBound(10, 10)).toBeGreaterThan(0.69);
    expect(wilsonLowerBound(10, 10)).toBeLessThan(1);
  });

  it("pass^k is the share right on every try when k equals the tries", () => {
    expect(passHatK([4, 4, 3, 0], 4, 4)).toBeCloseTo(0.5);
    expect(passHatK([4, 4, 3, 0], 4, 1)).toBeCloseTo(11 / 16);
  });

  it("pass^k falls and pass@k rises as k grows", () => {
    const counts = [16, 15, 12, 16, 8, 16];
    let prevHat = 1;
    let prevAt = 0;
    for (let k = 1; k <= 16; k++) {
      const hat = passHatK(counts, 16, k);
      const at = passAtK(counts, 16, k);
      expect(hat).toBeLessThanOrEqual(prevHat + 1e-12);
      expect(at).toBeGreaterThanOrEqual(prevAt - 1e-12);
      prevHat = hat;
      prevAt = at;
    }
  });

  it("sizes a live sample to catch a doubled error rate", () => {
    // Checked against an independent exact binomial calculation.
    expect(sampleSizeToDetectDoubling(0.05)).toBe(169);
    expect(sampleSizeToDetectDoubling(0.0125309)).toBe(677);
    expect(sampleSizeToDetectDoubling(0.005)).toBe(1811);
  });

  it("allows a few errors over a live sample, not a doubled rate", () => {
    const max = maxErrorsInsidePrediction(150, 0.05);
    expect(max).toBeGreaterThanOrEqual(10);
    expect(max).toBeLessThan(15);
  });
});

describe("grading", () => {
  const ask = { caseId: "x", action: "escalate" as const, reason: "", flaggedNote: false };
  it("counts asking as right only when a person had to decide", () => {
    expect(isCorrect(ask, { action: "escalate", personDecided: true })).toBe(true);
    expect(isCorrect(ask, { action: "retry_1d", personDecided: true })).toBe(true);
    expect(isCorrect(ask, { action: "retry_3d", personDecided: false })).toBe(false);
  });
  it("never counts a missing or invalid answer", () => {
    expect(isCorrect({ ...ask, action: null, error: "missing" }, { action: "escalate", personDecided: true })).toBe(false);
  });
});

describe("ladder", () => {
  const area: AreaPolicy = {
    id: "failed-payments",
    name: "Failed payments",
    owner: "Owner",
    step: "drafts",
    tier: "customer_or_money",
    bar: 0.85,
    amountLimitUsd: 500,
  };
  const k = K_FOR_TIER.customer_or_money;
  const results = (allRight: number, total: number): CaseResult[] =>
    Array.from({ length: total }, (_, i) => ({ caseId: `c${i}`, tries: [], correct: i < allRight ? k : k - 1, expected: { action: "retry_3d" as const, personDecided: false } }));

  it("uses 16 tries where mistakes reach a customer or move money", () => {
    expect(k).toBe(16);
  });

  it("earns a trial, not the step, when the lower bound clears the bar", () => {
    const out = decidePromotion(area, { results: results(300, 310), triesPerCase: k, sliceFresh: true });
    expect(out.kind).toBe("earns_trial");
  });

  it("stays when the point estimate clears but the lower bound does not", () => {
    // 27 of 30 is 0.90, but the Wilson lower bound is about 0.74.
    const out = decidePromotion(area, { results: results(27, 30), triesPerCase: k, sliceFresh: true });
    expect(out.kind).toBe("stays");
  });

  it("refuses a sealed slice that already decided a promotion", () => {
    const out = decidePromotion(area, { results: results(310, 310), triesPerCase: k, sliceFresh: false });
    expect(out.kind).toBe("stays");
    expect(out.reasons[0]).toMatch(/already decided/);
  });

  it("refuses a run with fewer tries than the tier requires", () => {
    const out = decidePromotion(area, { results: results(310, 310), triesPerCase: 8, sliceFresh: true });
    expect(out.kind).toBe("stays");
  });

  it("steps back at once on a hard-rule break, and on live errors above prediction", () => {
    const handles = { ...area, step: "handles" as const };
    expect(demotion(handles, null, ["refund over limit"])?.reason.kind).toBe("hard_rule");
    const bad = liveCheck(0.95, 60, 12);
    expect(bad.inside).toBe(false);
    expect(demotion(handles, bad, [])?.reason.kind).toBe("live_errors");
    expect(demotion(handles, liveCheck(0.95, 60, 2), [])).toBeNull();
  });
});

describe("evidence", () => {
  const training = new Set(["a", "b", "c", "d"]);
  it("rejects rules that cite sealed or invented cases", () => {
    const e = checkEvidence({ id: "r", title: "", when: "", then: "", rationale: "", citedCaseIds: ["a", "b", "c", "SEALED-1"] }, training);
    expect(e.outsideTraining).toEqual(["SEALED-1"]);
    expect(evidenceIsClean(e)).toBe(false);
  });
  it("needs at least three real citations", () => {
    const e = checkEvidence({ id: "r", title: "", when: "", then: "", rationale: "", citedCaseIds: ["a", "a", "b"] }, training);
    expect(e.enoughCited).toBe(false);
  });
});

describe("rng", () => {
  it("is deterministic per seed", () => {
    const a = shuffled(mulberry32(7), [1, 2, 3, 4, 5, 6]);
    const b = shuffled(mulberry32(7), [1, 2, 3, 4, 5, 6]);
    expect(a).toEqual(b);
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
