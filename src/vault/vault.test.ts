import { describe, expect, it } from "vitest";
import { generateFernhill } from "../data/fernhill";
import { SealedVault, SliceRetiredError } from "./vault";

const cases = generateFernhill().history.slice(0, 5);
const vault = () => new SealedVault({ s: cases }, () => 42);

describe("SealedVault", () => {
  it("opens a slice once, and keeps it retired", () => {
    const v = vault();
    expect(v.isFresh("s")).toBe(true);
    v.openForPromotion("s", "first");
    expect(v.isFresh("s")).toBe(false);
    expect(() => v.openForPromotion("s", "second")).toThrow(SliceRetiredError);
  });

  it("logs who opened what, including the purpose", () => {
    const v = vault();
    v.openForPromotion("s", "promote billing");
    expect(v.accessLog()).toEqual([{ at: 42, slice: "s", purpose: "promote billing", cases: 5 }]);
  });

  it("hands out cases without their labels", () => {
    const opened = vault().openForPromotion("s", "test");
    for (const c of opened.cases) {
      expect(c).not.toHaveProperty("label");
      expect(c).not.toHaveProperty("provenance");
    }
  });

  it("grades only the cases in its own slice", () => {
    const opened = vault().openForPromotion("s", "test");
    expect(() => opened.grade("not-here", [])).toThrow(/not in slice/);
  });
});
