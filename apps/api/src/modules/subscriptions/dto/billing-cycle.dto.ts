import { IsIn, IsOptional, IsString, MinLength } from "class-validator";

export const BILLING_CYCLES = ["monthly", "yearly"] as const;
export type BillingCycleInput = (typeof BILLING_CYCLES)[number];

export class CheckoutDto {
  @IsOptional()
  @IsIn(BILLING_CYCLES)
  cycle?: BillingCycleInput;
}

export class ActivatePlanDto extends CheckoutDto {
  @IsString()
  @MinLength(1)
  planSlug!: string;
}
