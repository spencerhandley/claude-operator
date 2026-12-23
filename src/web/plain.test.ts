import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { HouseRule } from "../core/types";
import { recordedPlainRule } from "./plain";

const read = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../public/replay/${name}`, import.meta.url), "utf8"));

/** Every rule Claude wrote in a recording, wherever it sits in the file. */
function rulesIn(node: unknown): HouseRule[] {
  if (Array.isArray(node)) return node.flatMap(rulesIn);
  if (typeof node !== "object" || node === null) return [];
  if ("when" in node && "then" in node && "citedCaseIds" in node) return [node as unknown as HouseRule];
  return Object.values(node).flatMap(rulesIn);
}

const draft = rulesIn(read("draft.json"));
const { script } = read("manifest.json") as { script: { review: Record<string, { edit?: { when: string; then: string } }> } };

describe("everyday wording", () => {
  it("covers every rule in the recorded run", () => {
    expect(draft).toHaveLength(12);
    for (const rule of [...draft, ...rulesIn(read("trial.json"))]) expect(recordedPlainRule(rule), rule.id).not.toBeNull();
  });

  it("still fits the rules after the recorded review", () => {
    for (const [id, r] of Object.entries(script.review)) {
      const rule = draft.find((x) => x.id === id);
      expect(recordedPlainRule({ ...(rule as HouseRule), ...r.edit }), id).not.toBeNull();
    }
  });

  it("is dropped when the owner changes what a rule does", () => {
    for (const rule of draft) expect(recordedPlainRule({ ...rule, when: `${rule.when}, weekdays only` }), rule.id).toBeNull();
  });
});
