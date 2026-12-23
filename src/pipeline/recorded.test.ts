import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { ReplayClient, type ReplayBundle } from "../model/replay";
import { Session, type ReplayManifest } from "./session";

/**
 * Plays the shipped recording through the real pipeline and checks the numbers
 * the README quotes. A changed prompt, schema name, seed or batch order changes
 * the replay keys, so this also fails if an edit would break the hosted demo.
 */
const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../../public/replay/${name}`, import.meta.url), "utf8")) as T;

describe("the recorded run", () => {
  const manifest = read<ReplayManifest>("manifest.json");
  const replay = new ReplayClient();
  for (const file of manifest.bundles) replay.add(read<ReplayBundle>(file));
  const session = new Session(replay, manifest.config, manifest.seed);
  const state = () => session.getState();

  beforeAll(async () => {
    await session.draft();
    session.applyRecordedReview(manifest.script, state().draft?.original ?? []);
    await session.promotionTest(16);
    await session.startTrial();
    for (const c of manifest.script.corrections) {
      const seq = state().trial?.entries.find((e) => e.caseId === c.caseId)?.seq ?? 0;
      await session.change(seq, c.corrected, c.reason);
    }
    await session.rerunPractice();
  });

  it("finishes without a missing answer, on the rules that were recorded", () => {
    expect(state().error).toBeNull();
    expect(session.ruleSetKey()).toBe(manifest.reviewedRuleSetKey);
    expect(state().reviews).toHaveLength(12);
    expect(session.ledger.entries()).toHaveLength(293);
  });

  it("gets 398 of 404 sealed cases right on all 16 tries", () => {
    const outcome = session.promotionOutcome();
    expect(outcome?.kind).toBe("earns_trial");
    expect(outcome?.stats).toMatchObject({ cases: 404, allRight: 398, k: 16 });
    expect(outcome?.stats?.passK).toBeCloseTo(0.985, 3);
    expect(outcome?.stats?.passKLower95).toBeCloseTo(0.968, 3);
    const misses = state().promotion?.results.filter((r) => r.correct < 16) ?? [];
    expect(misses.filter((m) => session.provenance(m.caseId)?.labelNoise)).toHaveLength(5);
  });

  it("matches the team on all 36 trial payments and breaks no hard rule", () => {
    expect(state().trial?.entries).toHaveLength(36);
    expect(session.liveCheck()?.errors).toBe(0);
    expect(session.hardRuleBreaks()).toEqual([]);
  });

  it("turns the correction into R13 and gets all 36 practice cases right on all 8 tries", () => {
    expect(state().proposed.map((p) => p.rule.id)).toEqual(["R13"]);
    expect(state().practice?.results.filter((r) => r.correct === 8)).toHaveLength(36);
  });
});
