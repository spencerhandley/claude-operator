import { describe, expect, it } from "vitest";
import { CostLedger } from "./ledger";
import { costUsd } from "./pricing";

const usage = { inputTokens: 1_000_000, cacheWriteTokens: 1_000_000, cacheReadTokens: 1_000_000, outputTokens: 1_000_000 };

describe("cost", () => {
  it("prices each kind of token at its own rate", () => {
    expect(costUsd("claude-opus-5-5", usage)).toBeCloseTo(4 + 5 + 0.2 + 20);
  });

  it("charges Haiku's higher rate when the prompt is over 100k tokens", () => {
    const short = { inputTokens: 100_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 0 };
    expect(costUsd("claude-haiku-5-5", short)).toBeCloseTo(0.01);
    expect(costUsd("claude-haiku-5-5", { ...short, inputTokens: 0, cacheWriteTokens: 120_000 })).toBeCloseTo(0.075);
  });

  it("totals by step and counts live and replayed calls apart", () => {
    const ledger = new CostLedger();
    const call = { step: "trial", model: "claude-opus-5-5", usage, latencyMs: 10 } as const;
    ledger.record({ ...call, source: "live" });
    ledger.record({ ...call, source: "replay" });
    const [trial] = ledger.byStep();
    expect(trial).toMatchObject({ step: "trial", calls: 2, live: 1, replayed: 1, latencyMs: 20 });
    expect(trial?.costUsd).toBeCloseTo(2 * 29.2);
  });
});
