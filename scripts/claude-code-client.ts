import { spawn } from "node:child_process";
import type { ModelClient, ModelRequest, ModelResponse } from "../src/model/types";

/**
 * Makes model calls through the Claude Code CLI (`claude -p`) instead of the
 * API. Used only by `npm run record`, so recordings can be made on a Claude
 * subscription. The request is the same one the browser sends; only the
 * transport differs:
 *
 *  - The CLI wraps the system prompt in its own small harness (about 1,100
 *    tokens), which shows up in the recorded input counts.
 *  - `--json-schema` constrains the reply the way output_config.format does.
 *  - Tools, MCP servers, slash commands and local settings are all off, so
 *    the model sees the prompt and nothing else from this machine.
 */
export class ClaudeCodeClient implements ModelClient {
  readonly kind = "claude-code" as const;

  constructor(private readonly opts: { retries?: number; timeoutMs?: number } = {}) {}

  async call(r: ModelRequest): Promise<ModelResponse> {
    const retries = this.opts.retries ?? 3;
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await this.#once(r);
      } catch (err) {
        lastError = err;
        await new Promise((res) => setTimeout(res, 2000 * (attempt + 1)));
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  #once(r: ModelRequest): Promise<ModelResponse> {
    const args = [
      "-p",
      "--output-format", "json",
      "--model", r.model,
      "--effort", r.effort,
      "--tools", "",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--setting-sources", "",
      "--system-prompt", r.system,
      "--json-schema", JSON.stringify(r.jsonSchema),
    ];
    const started = performance.now();
    return new Promise((resolve, reject) => {
      const child = spawn("claude", args, { stdio: ["pipe", "pipe", "pipe"] });
      const timer = setTimeout(() => child.kill("SIGTERM"), this.opts.timeoutMs ?? 600_000);
      let out = "";
      let err = "";
      child.stdout.on("data", (d: Buffer) => (out += d.toString()));
      child.stderr.on("data", (d: Buffer) => (err += d.toString()));
      child.on("error", reject);
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code !== 0) return reject(new Error(`claude exited ${code}: ${err.slice(0, 400)}`));
        try {
          const res = JSON.parse(out) as {
            is_error?: boolean;
            structured_output?: unknown;
            result?: string;
            usage: { input_tokens: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number; output_tokens: number };
          };
          if (res.is_error) return reject(new Error(`claude reported an error: ${res.result?.slice(0, 400) ?? ""}`));
          if (res.structured_output === undefined) return reject(new Error("No structured output in the reply."));
          resolve({
            output: res.structured_output,
            usage: {
              inputTokens: res.usage.input_tokens,
              cacheWriteTokens: res.usage.cache_creation_input_tokens ?? 0,
              cacheReadTokens: res.usage.cache_read_input_tokens ?? 0,
              outputTokens: res.usage.output_tokens,
            },
            latencyMs: Math.round(performance.now() - started),
            source: "live",
            model: r.model,
          });
        } catch (e) {
          reject(e instanceof Error ? e : new Error(String(e)));
        }
      });
      child.stdin.end(r.user);
    });
  }
}
