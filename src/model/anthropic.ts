import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import type { ModelClient, ModelRequest, ModelResponse } from "./types";

/**
 * Live calls through the official SDK.
 *
 * In the browser the key is the reviewer's own, pasted into Settings and held
 * in sessionStorage; requests go straight from their browser to the API and
 * nothing passes through a server of ours. That is the case the SDK's
 * dangerouslyAllowBrowser flag exists for. A deployment serving other people
 * would put this behind a server route instead.
 */
export class AnthropicClient implements ModelClient {
  readonly kind = "anthropic" as const;
  readonly #client: Anthropic;

  constructor(apiKey: string, opts: { browser?: boolean } = {}) {
    this.#client = new Anthropic({ apiKey, dangerouslyAllowBrowser: opts.browser ?? false, maxRetries: 4 });
  }

  async call(r: ModelRequest, signal?: AbortSignal): Promise<ModelResponse> {
    const started = performance.now();
    // The SDK refuses a plain request with a reply limit as high as the
    // drafting step's, so every call streams and waits for the whole message.
    const { type, schema } = jsonSchemaOutputFormat(r.jsonSchema as never);
    const stream = this.#client.messages.stream(
      {
        model: r.model,
        max_tokens: r.maxTokens,
        // The system prompt holds the house rules, shared by every call in a
        // step, so it is the cached prefix.
        system: [{ type: "text", text: r.system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: r.user }],
        thinking: { type: "adaptive" },
        output_config: { effort: r.effort, format: { type, schema } },
      },
      signal ? { signal } : undefined,
    );
    const msg = await stream.finalMessage();
    if (msg.stop_reason === "refusal") throw new Error("The model declined this request.");
    if (msg.stop_reason === "max_tokens") throw new Error("The reply hit max_tokens before it finished.");
    const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    return {
      output: JSON.parse(text) as unknown,
      usage: {
        inputTokens: msg.usage.input_tokens,
        cacheWriteTokens: msg.usage.cache_creation_input_tokens ?? 0,
        cacheReadTokens: msg.usage.cache_read_input_tokens ?? 0,
        outputTokens: msg.usage.output_tokens,
      },
      latencyMs: Math.round(performance.now() - started),
      source: "live",
      model: r.model,
    };
  }
}
