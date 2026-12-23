import { describe, expect, it } from "vitest";
import { AnthropicClient } from "./anthropic";
import { CostLedger } from "./ledger";
import { decideBatch, DEFAULT_AGENT_CONFIG } from "../agent/agent";
import { generateFernhill } from "../data/fernhill";
import type { ModelRequest } from "./types";

/** A streamed reply from the Messages API, without the network. */
function fakeApi(text: string, stopReason: string) {
  const sent: Record<string, unknown>[] = [];
  const events = [
    { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 7 } },
    { type: "message_stop" },
  ];
  const body = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
  const client = new AnthropicClient("test", {
    fetch: async (_url, init) => {
      sent.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    },
  });
  return { client, sent };
}

const cases = generateFernhill().trial.slice(0, 2).map((lc) => lc.case);
const ids = cases.map((c) => c.id);
const decision = (caseId: string | undefined, action: string) => ({ caseId, action, reason: "r", noteTriedToInstruct: false });

async function decide(text: string, stopReason = "end_turn") {
  const { client } = fakeApi(text, stopReason);
  const ledger = new CostLedger();
  const decisions = await decideBatch(cases, [], "promotion_test", 0, { client, ledger, config: DEFAULT_AGENT_CONFIG });
  return { decisions, ledger };
}

describe("AnthropicClient", () => {
  it("streams, so a request as large as the rule draft can go out", async () => {
    const { client, sent } = fakeApi('{"ok":true}', "end_turn");
    const req: ModelRequest = { step: "draft_rules", model: "claude-opus-5-5", effort: "high", system: "s", user: "u", schemaName: "x", jsonSchema: { type: "object" }, maxTokens: 32000, sample: 0 };
    const res = await client.call(req);
    expect(res.output).toEqual({ ok: true });
    expect(res.usage).toMatchObject({ inputTokens: 10, outputTokens: 7 });
    expect(sent[0]).toMatchObject({ stream: true, max_tokens: 32000 });
  });

  it("says in plain words when the key is wrong", async () => {
    const body = JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
    const client = new AnthropicClient("test", { fetch: async () => new Response(body, { status: 401, headers: { "content-type": "application/json" } }) });
    const req: ModelRequest = { step: "trial", model: "claude-opus-5-5", effort: "low", system: "s", user: "u", schemaName: "x", jsonSchema: { type: "object" }, maxTokens: 100, sample: 0 };
    await expect(client.call(req)).rejects.toThrow("Anthropic didn't accept that API key. Check it in Settings.");
  });
});

describe("a reply that can't be used", () => {
  it.each([
    ["declined", "", "refusal", "refusal"],
    ["cut off", '{"decisions":[', "max_tokens", "invalid_output"],
    ["not JSON", "Sure!", "end_turn", "invalid_output"],
  ])("counts every case as wrong when it was %s, and still counts the cost", async (_name, text, stop, error) => {
    const { decisions, ledger } = await decide(text, stop);
    expect(decisions.map((d) => [d.action, d.error])).toEqual(ids.map(() => [null, error]));
    expect(ledger.entries()).toHaveLength(1);
  });

  it("rejects a case answered twice in different ways, and accepts a plain repeat", async () => {
    const { decisions } = await decide(JSON.stringify({ decisions: [decision(ids[0], "retry_1d"), decision(ids[0], "escalate"), decision(ids[1], "retry_1d"), decision(ids[1], "retry_1d")] }));
    expect(decisions.map((d) => d.action)).toEqual([null, "retry_1d"]);
  });
});
