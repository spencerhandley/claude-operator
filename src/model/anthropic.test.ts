import { afterEach, describe, expect, it, vi } from "vitest";
import { AnthropicClient } from "./anthropic";
import type { ModelRequest } from "./types";

/** A streamed reply in the API's event format. */
function reply(text: string, stopReason = "end_turn"): Response {
  const events = [
    { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 12, output_tokens: 1 } } },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 7 } },
    { type: "message_stop" },
  ];
  return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
}

const draft: ModelRequest = {
  step: "draft_rules", model: "claude-opus-5-5", effort: "high", system: "s", user: "u", schemaName: "draft",
  jsonSchema: { type: "object", properties: {}, additionalProperties: false }, maxTokens: 32000, sample: 0,
};

describe("AnthropicClient", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends a request with the drafting step's reply limit, only to the Anthropic API", async () => {
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => reply('{"rules":[]}'));
    vi.stubGlobal("fetch", fetch);
    const res = await new AnthropicClient("test-key").call(draft);
    expect(res.output).toEqual({ rules: [] });
    expect(res.usage).toEqual({ inputTokens: 12, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 7 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new URL(String(fetch.mock.calls[0]?.[0])).origin).toBe("https://api.anthropic.com");
  });

  it("says so when a reply is cut off", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply('{"rules":[', "max_tokens")));
    await expect(new AnthropicClient("test-key").call(draft)).rejects.toThrow(/max_tokens/);
  });
});
