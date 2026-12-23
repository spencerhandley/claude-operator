import { describe, expect, it } from "vitest";
import { auditDone, gapClosed, INITIAL_SETUP, setupReducer, TRIAL_BLOCKER, type SetupAction } from "./setup";
import { GROUPS, ORDER, prerequisite, stepDone, type Progress } from "./steps";

const NOTHING: Progress = {
  connected: false, audited: false, accepted: false, limitsSet: false, drafted: false, reviewed: false,
  tested: false, earned: false, trialRun: false, refundsSettled: false, refundsStarted: false, visited: new Set(),
};
const EVERYTHING: Progress = {
  connected: true, audited: true, accepted: true, limitsSet: true, drafted: true, reviewed: true,
  tested: true, earned: true, trialRun: true, refundsSettled: true, refundsStarted: true, visited: new Set(ORDER),
};

describe("step order", () => {
  it("sends every step but the first back to the earliest thing missing", () => {
    for (const id of ORDER.slice(1)) expect(prerequisite(id, NOTHING)?.to, id).toBe("connect");
    expect(prerequisite("trial", { ...NOTHING, connected: true, audited: true, accepted: true, limitsSet: true })?.to).toBe("rules");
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

  it("closes the job's steps while a tool the job needs is disconnected", () => {
    for (const id of ["plan", "rules", "trial", "week7"] as const) expect(prerequisite(id, { ...EVERYTHING, connected: false, audited: false })?.to, id).toBe("connect");
  });

  it("keeps the company steps apart from the job's steps", () => {
    expect(GROUPS.map((g) => g.views[0]?.id)).toEqual(["connect", "plan", "next"]);
  });
});

describe("setup", () => {
  it("fills in every simulated step at once", () => {
    const s = setupReducer(INITIAL_SETUP, { type: "fill", upTo: ORDER.length });
    expect(s).toMatchObject({ accepted: true, limitsSet: true, gaps: { webhook: "sent" } });
  });

  it("leaves the step being opened, and everything after it, to the visitor", () => {
    const s = setupReducer(INITIAL_SETUP, { type: "fill", upTo: 4 });
    expect(auditDone(s)).toBe(true);
    expect(s).toMatchObject({ accepted: false, limitsSet: false, gaps: {} });
  });

  it("holds the trial until the billing gap is fixed or sent", () => {
    const after = (...actions: SetupAction[]) => gapClosed(actions.reduce(setupReducer, INITIAL_SETUP), TRIAL_BLOCKER);
    const fix: SetupAction = { type: "fix_gaps", ids: ["webhook", "bucket"] };
    expect(after()).toBe(false);
    expect(after(fix)).toBe(false);
    expect(after(fix, { type: "gap_fixed", id: "webhook" })).toBe(true);
    expect(after({ type: "send_gaps", ids: ["webhook"] })).toBe(true);
  });

  it("keeps the first choice for each gap, and ignores a fix that finishes after a reset", () => {
    const sent = setupReducer(INITIAL_SETUP, { type: "send_gaps", ids: ["webhook"] });
    expect(setupReducer(sent, { type: "fix_gaps", ids: ["webhook", "bucket"] }).gaps).toEqual({ webhook: "sent", bucket: "fixing" });
    expect(setupReducer(INITIAL_SETUP, { type: "gap_fixed", id: "webhook" }).gaps).toEqual({});
  });

  it("keeps the owner's limits when a tool is disconnected, but asks Claude to look again", () => {
    const set = setupReducer(INITIAL_SETUP, { type: "fill", upTo: ORDER.length });
    const s = setupReducer(set, { type: "disconnect", id: "slack" });
    expect(s.auditStep).toBeNull();
    expect(s.limitsSet && s.accepted).toBe(true);
  });
});
