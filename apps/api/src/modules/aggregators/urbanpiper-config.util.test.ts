import { describe, expect, it } from "vitest";
import { parseUrbanPiperConfig } from "./urbanpiper-config.util";

describe("parseUrbanPiperConfig", () => {
  it("treats a missing platform map as Swiggy and Zomato off", () => {
    const parsed = parseUrbanPiperConfig({ outlets: { out_1: { connected: false } } });
    expect(parsed.outlets.out_1?.platforms).toEqual({ swiggy: false, zomato: false });
  });
});
