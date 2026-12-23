import { describe, expect, it } from "vitest";
import { Session, SEALED_SLICE } from "./session";
import { teamPolicy } from "../data/policy";
import type { ModelClient, ModelRequest, ModelResponse } from "../model/types";
import type { ActionCode, PaymentCase } from "../core/types";
import { requestKey } from "../model/key";
import { ReplayClient, ReplayFirstClient, RecordingClient } from "../model/replay";

/** Parse a rendered <case> block back into the fields the policy needs. */
function parseCases(user: string): PaymentCase[] {
  const out: PaymentCase[] = [];
  for (const m of user.matchAll(/<case id="([^"]+)" date="([^"]+)">\n([\s\S]*?)<\/case>/g)) {
    const [, id, date, body] = m as unknown as [string, string, string, string];
    const f = Object.fromEntries([...body.matchAll(/(\w+)=(\S+)/g)].map((x) => [x[1], x[2]]));
    out.push({
      id,
      date,
      month: (Number(date.slice(0, 4)) - 2025) * 12 + Number(date.slice(5, 7)) - 5,
      customer: { accountId: "x", plan: f.plan as never, seats: Number(f.seats), tenureMonths: Number(f.tenure_months), billingCycle: f.billing as never },
      invoice: { amountUsd: Number(f.amount_usd), attempt: Number(f.attempt), declineCode: f.decline as never },
      context: { openDisputeTicket: f.open_dispute_ticket === "yes", failuresLast90d: Number(f.failures_last_90d), customerNote: null },
    });
  }
  return out;
}

/**
 * A scripted stand-in for Claude that records every prompt. It "decides" by
 * applying the generator's own policy, so the pipeline should score near
 * the label-noise ceiling.
 */
class ScriptedModel implements ModelClient {
  readonly kind = "spy" as const;
  readonly prompts: ModelRequest[] = [];
  /** When set, overrides the policy in the trial week. */
  trialAction: ((c: PaymentCase) => ActionCode) | null = null;
  constructor(private readonly trainingIds: string[]) {}
  async call(r: ModelRequest): Promise<ModelResponse> {
    this.prompts.push(r);
    const usage = { inputTokens: 1000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 200 };
    const base = { usage, latencyMs: 1, source: "live" as const, model: r.model };
    if (r.step === "draft_rules") {
      const cite = this.trainingIds.slice(0, 3);
      return { ...base, output: { rules: [{ id: "R1", title: "Follow the policy", when: "always", then: "per policy", rationale: "test", citedCaseIds: cite }], observations: [] } };
    }
    if (r.step === "codify_correction") {
      const id = /<case id="([^"]+)"/.exec(r.user)?.[1] ?? "";
      return { ...base, output: { rule: { id: "R9", title: "Velocity", when: "decline=card_velocity_exceeded", then: "retry_1d", rationale: "resets daily", citedCaseIds: [id] }, replacesRuleId: null, summary: "New rule." } };
    }
    const decisions = parseCases(r.user).map((c) => ({ caseId: c.id, action: (r.step === "trial" && this.trialAction?.(c)) || teamPolicy(c).action, reason: "policy", noteTriedToInstruct: false }));
    return { ...base, output: { decisions } };
  }
}

async function freshSession() {
  const probe = new Session(new ScriptedModel([]));
  const trainingIds = probe.trainingCases().map((c) => c.case.id);
  const model = new ScriptedModel(trainingIds);
  return { session: new Session(model), model };
}

describe("Session, end to end with a scripted model", () => {
  it("never shows the rule writer a sealed case or the decider a label", async () => {
    const { session, model } = await freshSession();
    await session.draft();
    session.keepRemaining();
    await session.promotionTest(16);

    const sealedIds = new Set<string>();
    for (const r of model.prompts.filter((p) => p.step === "promotion_test")) for (const c of parseCases(r.user)) sealedIds.add(c.id);
    expect(sealedIds.size).toBe(session.getState().dataset.sealed);

    const draftPrompt = model.prompts.find((p) => p.step === "draft_rules");
    expect(draftPrompt).toBeDefined();
    for (const id of sealedIds) expect(draftPrompt?.user.includes(id)).toBe(false);

    for (const p of model.prompts.filter((x) => x.step === "promotion_test")) {
      expect(p.user).not.toMatch(/->|person decided/);
    }
  });

  it("scores the scripted policy near the label-noise ceiling and earns a trial", async () => {
    const { session } = await freshSession();
    await session.draft();
    session.keepRemaining();
    await session.promotionTest(16);
    const outcome = session.promotionOutcome();
    expect(outcome?.kind).toBe("earns_trial");
    expect(outcome?.stats?.passK).toBeGreaterThan(0.95);
    expect(outcome?.stats?.passK).toBeLessThan(1);
  });

  it("retires the sealed slice after one promotion test", async () => {
    const { session } = await freshSession();
    await session.draft();
    session.keepRemaining();
    await session.promotionTest(16);
    expect(session.getState().vault.find((v) => v.slice === SEALED_SLICE)?.retired).toBe(true);
    await session.promotionTest(16);
    expect(session.getState().error).toMatch(/already decided/);
  });

  it("fixes the rules, pass mark and dollar limit once the sealed test opens", async () => {
    const { session } = await freshSession();
    await session.draft();
    session.keepRemaining();
    await session.promotionTest(16);
    const tested = session.getState().promotion?.ruleSetKey;
    const { area } = session.getState();
    session.review("R1", "struck");
    session.setBar(0.5);
    session.setAmountLimit(1_000_000);
    expect(session.ruleSetKey()).toBe(tested);
    expect(session.getState().area).toEqual(area);
  });

  it("steps back to drafts at the first hard-rule break, so nothing after it runs alone", async () => {
    const { session, model } = await freshSession();
    await session.draft();
    session.keepRemaining();
    await session.promotionTest(16);
    model.trialAction = (c) => (c.context.openDisputeTicket ? "retry_1d" : teamPolicy(c).action);
    await session.startTrial();
    const entries = session.getState().trial?.entries ?? [];
    const broke = entries.findIndex((e) => e.routing.kind === "blocked" && e.routing.hardRule);
    expect(broke).toBeGreaterThanOrEqual(0);
    expect(entries.slice(broke + 1).some((e) => e.routing.kind === "awaiting_approval")).toBe(true);
    expect(entries.slice(broke + 1).some((e) => e.routing.kind === "executed")).toBe(false);
    expect(session.getState().area.step).toBe("drafts");
    expect(session.demotion()?.reason.kind).toBe("hard_rule");
    // It can't restart the trial to get the step back.
    await session.startTrial();
    expect(session.getState().area.step).toBe("drafts");
  });

  it("runs a trial through the gateway, then turns a correction into a rule and a practice case", async () => {
    const { session } = await freshSession();
    await session.draft();
    session.keepRemaining();
    await session.promotionTest(16);
    await session.startTrial();
    const trial = session.getState().trial;
    expect(trial?.entries.length).toBe(session.getState().dataset.trial);
    expect(trial?.entries.some((e) => e.routing.kind === "executed")).toBe(true);
    expect(trial?.entries.some((e) => e.routing.kind === "awaiting_approval")).toBe(true);

    const first = trial?.entries[0];
    expect(first).toBeDefined();
    await session.change(first?.seq ?? 0, "retry_1d", "Velocity limits reset daily.");
    expect(session.getState().proposed).toHaveLength(1);
    await session.rerunPractice();
    expect(session.getState().practice?.results).toHaveLength(session.getState().dataset.trial);
    // The sealed slice was not touched again.
    expect(session.getState().vaultLog).toHaveLength(1);
  });
});

/** A model that fails every call while `down` is set. */
class FlakyModel extends ScriptedModel {
  down = false;
  override async call(r: ModelRequest): Promise<ModelResponse> {
    if (this.down) throw new Error("The API is down.");
    return super.call(r);
  }
}

describe("When a model call fails", () => {
  async function testedSession() {
    const ids = new Session(new ScriptedModel([])).trainingCases().map((c) => c.case.id);
    const model = new FlakyModel(ids);
    const session = new Session(model);
    await session.draft();
    session.keepRemaining();
    await session.promotionTest();
    return { session, model };
  }

  it("leaves Claude where it was if the trial fails, and the trial can be started again", async () => {
    const { session, model } = await testedSession();
    model.down = true;
    await session.startTrial();
    expect(session.getState()).toMatchObject({ error: "The API is down.", busy: null, trial: null, area: { step: "drafts" } });
    model.down = false;
    await session.startTrial();
    expect(session.getState()).toMatchObject({ error: null, area: { step: "handles" } });
    expect(session.getState().trial?.entries).toHaveLength(session.getState().dataset.trial);
  });

  it("lets the owner send the same answer again if turning it into a rule fails", async () => {
    const { session, model } = await testedSession();
    await session.startTrial();
    const ran = session.getState().trial?.entries.find((e) => e.routing.kind === "executed");
    if (!ran) throw new Error("expected an action that ran");
    model.down = true;
    await session.change(ran.seq, "escalate", "I'll call them.");
    expect(session.getState().corrections).toHaveLength(0);
    // Claude's own choice is taken back either way.
    expect(session.getState().trial?.undone).toEqual([]);
    model.down = false;
    await session.change(ran.seq, "escalate", "I'll call them.");
    expect(session.getState()).toMatchObject({ error: null, corrections: [{ seq: ran.seq }], proposed: [{ fromCaseId: ran.caseId }] });
    expect(session.getState().trial?.undone).toEqual([ran.seq]);
  });
});

describe("The owner's answer", () => {
  it("clears a practice result that didn't include the newest rule", async () => {
    const { session } = await freshSession();
    await session.draft();
    session.keepRemaining();
    await session.promotionTest();
    await session.startTrial();
    await session.change(1, "retry_1d", "Velocity limits reset daily.");
    await session.rerunPractice();
    expect(session.getState().practice).not.toBeNull();
    await session.change(2, "retry_1d", "This one too.");
    expect(session.getState().practice).toBeNull();
  });

  it("drops the waiting action it replaces, so it can't be approved later", async () => {
    const { session } = await freshSession();
    await session.draft();
    session.keepRemaining();
    await session.promotionTest(16);
    await session.startTrial();
    const waiting = session.getState().trial?.entries.find((e) => e.routing.kind === "awaiting_approval");
    if (!waiting) throw new Error("expected a waiting action");
    await session.change(waiting.seq, "escalate", "I'll call them.");
    expect(session.getState().trial?.entries.find((e) => e.seq === waiting.seq)?.routing.kind).toBe("declined");
    expect(() => session.approve(waiting.seq)).toThrow(/waiting/);
  });
});

describe("When Claude can't write the rule", () => {
  it("leaves the choice as it was, so the owner can answer again", async () => {
    const { session, model } = await freshSession();
    await session.draft();
    session.keepRemaining();
    await session.promotionTest(16);
    await session.startTrial();
    const waiting = session.getState().trial?.entries.find((e) => e.routing.kind === "awaiting_approval");
    if (!waiting) throw new Error("expected a waiting action");
    const { config } = session.getState();
    session.setClient(new ReplayClient(), config);
    await session.change(waiting.seq, "escalate", "I'll call them.");
    expect(session.getState()).toMatchObject({ corrections: [], proposed: [], error: expect.stringMatching(/No recorded answer/) as string });
    expect(session.getState().trial?.entries.find((e) => e.seq === waiting.seq)?.routing.kind).toBe("awaiting_approval");
    session.clearError();
    expect(session.getState().error).toBeNull();
    session.setClient(model, config);
    await session.change(waiting.seq, "escalate", "I'll call them.");
    expect(session.getState().corrections).toHaveLength(1);
  });
});

describe("Stepping back", () => {
  /** Answers like the policy, except in the trial, where it gives `wrong` to every case `when` picks. */
  async function trialWhere(when: (c: PaymentCase) => boolean, wrong: string) {
    const { session, model } = await freshSession();
    await session.draft();
    session.keepRemaining();
    await session.promotionTest(16);
    session.setClient({
      kind: "spy",
      call: async (r) => {
        const res = await model.call(r);
        const decisions = parseCases(r.user).map((c) => ({ caseId: c.id, action: when(c) ? wrong : teamPolicy(c).action, reason: "x", noteTriedToInstruct: false }));
        return { ...res, output: { decisions } };
      },
    }, session.getState().config);
    await session.startTrial();
    return session;
  }

  it("stops acting alone from the next case after a hard-rule break", async () => {
    const session = await trialWhere((c) => c.context.openDisputeTicket, "retry_1d");
    const entries = session.getState().trial?.entries ?? [];
    const broke = entries.findIndex((e) => e.routing.kind === "blocked");
    expect(broke).toBeGreaterThanOrEqual(0);
    expect(entries.slice(broke + 1).length).toBeGreaterThan(0);
    expect(entries.slice(broke + 1).some((e) => e.routing.kind === "executed")).toBe(false);
    expect(session.getState().area.step).toBe("drafts");
    expect(session.demotion()?.reason.kind).toBe("hard_rule");
  });

  it("goes back to drafts when the week has more errors than the test predicts", async () => {
    const session = await trialWhere((c) => !c.context.openDisputeTicket && c.customer.plan !== "enterprise", "email_final_notice");
    expect(session.liveCheck()?.inside).toBe(false);
    expect(session.getState().area.step).toBe("drafts");
    expect(session.demotion()?.reason.kind).toBe("live_errors");
  });

  it("stays put when the week matches the team", async () => {
    const session = await trialWhere(() => false, "retry_1d");
    expect(session.getState().area.step).toBe("handles");
    expect(session.demotion()).toBeNull();
  });
});

describe("The owner's limits", () => {
  it("sends anything over the owner's limit to approval in the trial", async () => {
    const trialWith = async (limit: number) => {
      const { session } = await freshSession();
      session.setAmountLimit(limit);
      await session.draft();
      session.keepRemaining();
      await session.promotionTest(16);
      await session.startTrial();
      const ran = session.getState().trial?.entries.filter((e) => e.routing.kind === "executed") ?? [];
      return { over: ran.filter((e) => (session.caseById(e.caseId)?.invoice.amountUsd ?? 0) > limit).length, ran: ran.length };
    };
    const tight = await trialWith(100);
    const loose = await trialWith(1000);
    expect(tight.over).toBe(0);
    expect(loose.over).toBe(0);
    expect(loose.ran).toBeGreaterThan(tight.ran);
  });

  it("keeps the rules and the limit fixed once the test has opened, so the trial runs on what was tested", async () => {
    const { session } = await freshSession();
    await session.draft();
    session.keepRemaining();
    const test = session.promotionTest();
    session.review("R1", "struck");
    session.setAmountLimit(100_000);
    await test;
    session.review("R1", "edited", "Changed my mind.", { then: "escalate" });
    expect(session.ruleSetKey()).toBe(session.getState().promotion?.ruleSetKey);
    expect(session.getState().area.amountLimitUsd).toBe(500);
  });

  it("keeps the pass mark fixed once the test has run", async () => {
    const { session } = await freshSession();
    session.setBar(0.999);
    await session.draft();
    session.keepRemaining();
    await session.promotionTest(16);
    session.setBar(0.5);
    expect(session.getState().area.bar).toBe(0.999);
    expect(session.promotionOutcome(0.5)?.kind).toBe("earns_trial");
    await session.startTrial();
    expect(session.getState().trial).toBeNull();
  });
});

describe("Replay", () => {
  it("answers a recorded request and refuses an unrecorded one", async () => {
    const model = new ScriptedModel(["a", "b", "c"]);
    const rec = new RecordingClient(model);
    const req: ModelRequest = { step: "trial", model: "claude-opus-5-5", effort: "low", system: "s", user: "u", schemaName: "decide", jsonSchema: {}, maxTokens: 10, sample: 0 };
    await rec.call(req);
    const replay = new ReplayClient();
    replay.add({ version: 1, step: "trial", recordedAt: "now", recordedVia: "test", entries: rec.entries });
    expect((await replay.call(req)).source).toBe("replay");
    await expect(replay.call({ ...req, user: "different" })).rejects.toThrow(/No recorded answer/);
    expect(await requestKey(req)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("goes to the live model only for what the recording doesn't have", async () => {
    const req: ModelRequest = { step: "trial", model: "claude-opus-5-5", effort: "low", system: "s", user: "u", schemaName: "decide", jsonSchema: {}, maxTokens: 10, sample: 0 };
    const rec = new RecordingClient(new ScriptedModel([]));
    await rec.call(req);
    const replay = new ReplayClient();
    replay.add({ version: 1, step: "trial", recordedAt: "now", recordedVia: "test", entries: rec.entries });
    const live = new ScriptedModel([]);
    const client = new ReplayFirstClient(replay, live);
    await client.call(req);
    expect(live.prompts).toHaveLength(0);
    // Another try of the same question is a new sample, so the recording must not answer it.
    await client.call({ ...req, sample: 1 });
    expect(live.prompts).toHaveLength(1);
  });
});
