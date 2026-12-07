import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { describe, expect, it } from "vitest";
import { ActivatePlanDto, CheckoutDto } from "./billing-cycle.dto";

const errors = (cls: new () => object, body: object) =>
  validateSync(plainToInstance(cls, body)).map((e) => e.property);

describe("billing cycle DTOs", () => {
  it("accepts monthly, yearly or no cycle", () => {
    expect(errors(CheckoutDto, {})).toEqual([]);
    expect(errors(CheckoutDto, { cycle: "monthly" })).toEqual([]);
    expect(errors(ActivatePlanDto, { planSlug: "starter", cycle: "yearly" })).toEqual([]);
  });

  it("rejects unknown cycles and a missing plan slug", () => {
    expect(errors(CheckoutDto, { cycle: "weekly" })).toEqual(["cycle"]);
    expect(errors(ActivatePlanDto, { cycle: "yearly" })).toEqual(["planSlug"]);
  });
});
