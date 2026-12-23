import { afterEach, describe, expect, it, vi } from "vitest";
import { AnthropicClient } from "./anthropic";
import type { ModelRequest } from "./types";

const request: ModelRequest = { step: "draft_rules", model: "claude-opus-5-5", effort: "high", system: "s", user: "u", schemaName: "draft_rules", jsonSchema: { type: "object", properties: {}, additionalProperties: false }, maxTokens: 32000, sample: 0 };

afterEach(() => vi.unstubAllGlobals());

const event = (data: { type: string } & Record<string, unknown>) => `event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`;

/** A reply in the API's streaming format. Nothing here touches the network. */
function reply(text: string, stopReason = "end_turn"): Response {
  const body = [
    event({ type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 0, output_tokens: 1 } } }),
    event({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }),
    event({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }),
    event({ type: "content_block_stop", index: 0 }),
    event({ type: "message_delta", delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 7 } }),
    event({ type: "message_stop" }),
  ].join("");
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

describe("AnthropicClient", () => {
  it("sends the longest request, the rule draft, which the SDK refuses to send without streaming", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply('{"rules":[]}')));
    const res = await new AnthropicClient("test").call(request);
    expect(res).toMatchObject({ output: { rules: [] }, source: "live", usage: { inputTokens: 10, cacheWriteTokens: 5, cacheReadTokens: 0, outputTokens: 7 } });
  });

  it("names a reply that ran out of room instead of failing to parse it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply('{"rules":[', "max_tokens")));
    await expect(new AnthropicClient("test").call(request)).rejects.toThrow(/max_tokens/);
  });

  it("says in plain words when the key is wrong", async () => {
    const body = JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 401, headers: { "content-type": "application/json" } })));
    await expect(new AnthropicClient("test").call(request)).rejects.toThrow("Anthropic didn't accept that API key. Check it in Settings.");
  });
});
