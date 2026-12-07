import { describe, expect, it } from "vitest";
import { sampleCategoryNames } from "./organizations.service";

describe("sampleCategoryNames", () => {
  it("keeps clean unique names", () => {
    expect(sampleCategoryNames(["Starters", " Main Course ", "starters", "", 4, "Breads"])).toEqual([
      "Starters",
      "Main Course",
      "Breads",
    ]);
  });
  it("ignores non-arrays and caps the list", () => {
    expect(sampleCategoryNames("Starters")).toEqual([]);
    expect(sampleCategoryNames(Array.from({ length: 20 }, (_, i) => `C${i}`))).toHaveLength(12);
  });
});
