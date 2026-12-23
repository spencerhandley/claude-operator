import { describe, expect, it } from "vitest";
import { auditDone, INITIAL_SETUP, planSigned, setupReducer } from "./setup";
import { GROUPS, ORDER, prerequisite, stepDone, type Progress } from "./steps";

const NOTHING: Progress = {
  connected: false, audited: false, accepted: false, signed: false, drafted: false, reviewed: false,
  tested: false, earned: false, trialRun: false, refundsSettled: false, refundsStarted: false, visited: new Set(),
};
const EVERYTHING: Progress = {
  connected: true, audited: true, accepted: true, signed: true, drafted: true, reviewed: true,
  tested: true, earned: true, trialRun: true, refundsSettled: true, refundsStarted: true, visited: new Set(ORDER),
};

describe("step order", () => {
  it("sends every step but the first back to the earliest thing missing", () => {
    for (const id of ORDER.slice(1)) expect(prerequisite(id, NOTHING)?.to, id).toBe("connect");
    expect(prerequisite("trial", { ...NOTHING, connected: true, audited: true, accepted: true, signed: true })?.to).toBe("rules");
  });

  it("never points forward, and opens and ticks everything at the end", () => {
    for (const id of ORDER) {
      const p = prerequisite(id, NOTHING);
      if (p) expect(ORDER.indexOf(p.to), id).toBeLessThan(ORDER.indexOf(id));
      expect(prerequisite(id, EVERYTHING), id).toBeNull();
      expect(stepDone(id, EVERYTHING), id).toBe(true);
      expect(stepDone(id, NOTHING), id).toBe(false);
    }
  });

  it("keeps the company steps apart from the job's steps", () => {
    expect(GROUPS.map((g) => g.views[0]?.id)).toEqual(["connect", "plan", "next"]);
  });
});

describe("setup", () => {
  it("fills in every simulated step at once", () => {
    const s = setupReducer(INITIAL_SETUP, { type: "fill", upTo: ORDER.length });
    expect(planSigned(s)).toBe(true);
    expect(s).toMatchObject({ accepted: true, gapsSent: true });
  });

  it("leaves the step being opened, and everything after it, to the visitor", () => {
    const s = setupReducer(INITIAL_SETUP, { type: "fill", upTo: 4 });
    expect(auditDone(s)).toBe(true);
    expect(s.accepted || planSigned(s) || s.gapsSent).toBe(false);
  });

  it("ignores the CEO's approval when the owner hasn't signed", () => {
    expect(setupReducer(INITIAL_SETUP, { type: "sign", who: "ceo" }).signed.ceo).toBe(false);
  });

  it("keeps a signed plan when a tool is disconnected, but asks Claude to look again", () => {
    const signed = setupReducer(INITIAL_SETUP, { type: "fill", upTo: ORDER.length });
    const s = setupReducer(signed, { type: "disconnect", id: "slack" });
    expect(s.auditStep).toBeNull();
    expect(planSigned(s) && s.accepted).toBe(true);
  });
});
