import { describe, expect, it } from "vitest";
import { assertSlideHasContent } from "./promo-display.service";

describe("assertSlideHasContent", () => {
  it("rejects a slide with no title and no image", () => {
    expect(() => assertSlideHasContent("  ", null)).toThrow(/title or an image/);
  });
  it("accepts either one", () => {
    expect(() => assertSlideHasContent("Diwali offer", null)).not.toThrow();
    expect(() => assertSlideHasContent(undefined, "https://x/y.png")).not.toThrow();
  });
});
