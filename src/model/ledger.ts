import { costUsd } from "./pricing";
import type { ModelId, StepId, Usage } from "./types";

export interface LedgerEntry {
  step: StepId;
  model: ModelId;
  usage: Usage;
  costUsd: number;
  latencyMs: number;
  source: "live" | "replay";
}

export interface StepTotals {
  step: StepId;
  calls: number;
  usage: Usage;
  costUsd: number;
  latencyMs: number;
  live: number;
  replayed: number;
}

/** Every model call, priced at list rates whether it ran live or replayed. */
export class CostLedger {
  readonly #entries: LedgerEntry[] = [];
  readonly #listeners = new Set<() => void>();

  record(entry: Omit<LedgerEntry, "costUsd">): void {
    this.#entries.push({ ...entry, costUsd: costUsd(entry.model, entry.usage) });
    for (const fn of this.#listeners) fn();
  }

  entries(): readonly LedgerEntry[] {
    return this.#entries;
  }

  byStep(): StepTotals[] {
    const map = new Map<StepId, StepTotals>();
    for (const e of this.#entries) {
      const t = map.get(e.step) ?? {
        step: e.step,
        calls: 0,
        usage: { inputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 0 },
        costUsd: 0,
        latencyMs: 0,
        live: 0,
        replayed: 0,
      };
      t.calls += 1;
      t.usage.inputTokens += e.usage.inputTokens;
      t.usage.cacheWriteTokens += e.usage.cacheWriteTokens;
      t.usage.cacheReadTokens += e.usage.cacheReadTokens;
      t.usage.outputTokens += e.usage.outputTokens;
      t.costUsd += e.costUsd;
      t.latencyMs += e.latencyMs;
      if (e.source === "live") t.live += 1;
      else t.replayed += 1;
      map.set(e.step, t);
    }
    return [...map.values()];
  }

  subscribe(fn: () => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  clear(): void {
    this.#entries.length = 0;
    for (const fn of this.#listeners) fn();
  }
}
