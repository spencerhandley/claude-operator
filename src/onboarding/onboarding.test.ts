import { describe, expect, it } from "vitest";
import { COMPANY, generateFernhill, HISTORY_MONTHS, TRAINING_MONTHS } from "../data/fernhill";
import { ACTION_CODES } from "../core/types";
import { auditEvents, CONNECTORS, FAILED_PAYMENTS, HOURS_PER_PERSON, LANES, REFUNDS, TEAMS, WEEK_SEVEN, WORK_AREAS, type ConnectorId } from "./company";
import { rankAreas, readHoldout, recommend } from "./recommend";

const all = new Set(CONNECTORS.map((c) => c.id));
const required = new Set(CONNECTORS.filter((c) => c.required).map((c) => c.id));
const BAR = 0.85;

describe("simulated company data", () => {
  it("agrees with the generated failed-payment history", () => {
    const { history } = generateFernhill();
    const area = WORK_AREAS.find((a) => a.id === FAILED_PAYMENTS);
    expect(area?.sealedCases).toBe(history.filter((c) => c.case.month > TRAINING_MONTHS).length);
    expect(area?.actions).toContain(`${ACTION_CODES.length} actions`);
    expect(CONNECTORS.find((c) => c.id === "stripe")?.found).toContain(history.length.toLocaleString("en-US"));
  });

  it("accounts for every person and every hour", () => {
    expect(TEAMS.reduce((s, t) => s + t.people, 0)).toBe(COMPANY.headcount);
    for (const t of TEAMS) {
      expect(LANES.reduce((s, l) => s + t.hours[l], 0), t.name).toBe(t.people * HOURS_PER_PERSON);
      for (const l of LANES) {
        const listed = t.examples.filter((e) => e.lane === l).reduce((s, e) => s + e.hours, 0);
        expect(listed, `${t.name} ${l}`).toBeLessThanOrEqual(t.hours[l]);
      }
    }
  });
});

describe("where to start", () => {
  it("recommends failed payments, with everything or only the required services connected", () => {
    for (const set of [all, required]) expect(recommend(rankAreas(WORK_AREAS, set, BAR))?.area.id).toBe(FAILED_PAYMENTS);
  });

  it("does not score an area whose services are not connected", () => {
    const noBilling = new Set<ConnectorId>([...all].filter((id) => id !== "stripe"));
    const ranked = rankAreas(WORK_AREAS, noBilling, BAR);
    expect(ranked.find((r) => r.area.id === FAILED_PAYMENTS)).toMatchObject({ missing: ["stripe"], checks: [] });
    expect(recommend(ranked)).toBeNull();
  });

  it("moves refunds up once their open rule is settled", () => {
    const rest = WORK_AREAS.filter((a) => a.id !== FAILED_PAYMENTS);
    expect(recommend(rankAreas(rest, all, BAR))).toBeNull();
    const settled = rest.map((a) => (a.id === REFUNDS ? { ...a, agreement: 0.96 } : a));
    // Every bar the plan offers, so no choice there leads to a dead end.
    for (const bar of [0.8, 0.85, 0.9]) expect(recommend(rankAreas(settled, all, bar))?.area.id, String(bar)).toBe(REFUNDS);
  });

  it("plays back only what is connected", () => {
    const events = auditEvents(required);
    expect(events.every((e) => !e.source || required.has(e.source))).toBe(true);
    expect(auditEvents(all).length).toBeGreaterThan(events.length);
  });
});

describe("holdout", () => {
  it("won't call a gap whose interval includes zero", () => {
    const r = readHoldout(WEEK_SEVEN);
    expect(r.difference).toBeCloseTo(0.13, 2);
    expect(r.callable).toBe(false);
    expect(r.weeksToGo).toBe(9);
  });

  it("handles about as many cases as five weeks at the latest volume would bring", () => {
    const recent = generateFernhill().history.filter((c) => c.case.month > TRAINING_MONTHS);
    const eligible = recent.filter((c) => c.label.action !== "escalate" && c.case.customer.plan !== "enterprise").length / (HISTORY_MONTHS - TRAINING_MONTHS);
    const expected = (eligible * 12 * WEEK_SEVEN.weeks) / 52;
    expect(Math.abs(WEEK_SEVEN.handled + WEEK_SEVEN.heldOut - expected)).toBeLessThan(5);
  });
});
