import type { ModelId, Usage } from "./types";

/**
 * List prices in USD per million tokens, from
 * https://platform.claude.com/docs/en/about-claude/pricing (read 2026-12-20).
 * Cache writes use the 5-minute rate, which is what the app requests.
 */
export const PRICING_SOURCE = { url: "https://platform.claude.com/docs/en/about-claude/pricing", checked: "2026-12-20" } as const;

interface Price {
  input: number;
  cacheWrite5m: number;
  cacheRead: number;
  output: number;
}

export const PRICES: Record<ModelId, Price> = {
  "claude-opus-5-5": { input: 4, cacheWrite5m: 5, cacheRead: 0.2, output: 20 },
  "claude-sonnet-5-5": { input: 2, cacheWrite5m: 2.5, cacheRead: 0.1, output: 10 },
  // Haiku 5.5's rate for prompts up to 100k tokens; every prompt here is smaller.
  "claude-haiku-5-5": { input: 0.1, cacheWrite5m: 0.125, cacheRead: 0.01, output: 0.5 },
};

export function costUsd(model: ModelId, u: Usage): number {
  const p = PRICES[model];
  return (u.inputTokens * p.input + u.cacheWriteTokens * p.cacheWrite5m + u.cacheReadTokens * p.cacheRead + u.outputTokens * p.output) / 1_000_000;
}
