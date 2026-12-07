import { describe, expect, it } from "vitest";
import { defaultPresetNameFor, INDIA_TAX_PRESETS, RESTAURANT_TAX_PRESET_NAME } from "./tax.presets";

describe("defaultPresetNameFor", () => {
  it("defaults restaurant-service businesses to the 5% preset", () => {
    for (const t of ["restaurant", "cafe", "food_truck", "bakery", "qsr", "cloud_kitchen", null]) {
      expect(defaultPresetNameFor(t)).toBe(RESTAURANT_TAX_PRESET_NAME);
    }
  });
  it("leaves bars and catering for the owner to choose", () => {
    expect(defaultPresetNameFor("bar")).toBeNull();
    expect(defaultPresetNameFor("catering")).toBeNull();
  });
  it("names an existing preset", () => {
    expect(INDIA_TAX_PRESETS.some((p) => p.name === RESTAURANT_TAX_PRESET_NAME)).toBe(true);
  });
});
