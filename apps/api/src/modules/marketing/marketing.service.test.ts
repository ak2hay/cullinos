import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { MarketingService } from "./marketing.service";

describe("createHeroSlide", () => {
  const create = MarketingService.prototype.createHeroSlide;

  it("rejects a blank headline before saving", () => {
    expect(() => create.call({}, { headline: "  ", headlineAccent: "", subline: "" })).toThrow(BadRequestException);
  });
});
