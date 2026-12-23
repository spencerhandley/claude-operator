import { describe, expect, it } from "vitest";
import { mapPool } from "./pool";

const tick = () => new Promise((r) => setTimeout(r, 1));

describe("mapPool", () => {
  it("keeps input order and stays inside the limit", async () => {
    let running = 0;
    let most = 0;
    const out = await mapPool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      most = Math.max(most, ++running);
      await tick();
      running--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14]);
    expect(most).toBe(3);
  });

  it("starts nothing new after a failure, because each item can be a paid call", async () => {
    let started = 0;
    const run = mapPool(Array.from({ length: 50 }, (_, i) => i), 4, async (i) => {
      started++;
      await tick();
      if (i === 0) throw new Error("rate limited");
    });
    await expect(run).rejects.toThrow("rate limited");
    await new Promise((r) => setTimeout(r, 20));
    expect(started).toBeLessThanOrEqual(8);
  });
});
