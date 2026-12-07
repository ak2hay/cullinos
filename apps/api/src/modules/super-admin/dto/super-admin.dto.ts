import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";
import { Transform } from "class-transformer";

export class SuperAdminLoginDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim().toLowerCase() : value))
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(4)
  @MaxLength(128)
  password!: string;
}

export class SuspendOrgDto {
  /** Required for every platform role except owner. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ManageSubscriptionDto {
  @IsString()
  planId!: string;

  @IsString()
  status!: string;
}

export class ImpersonateOrgDto {
  /** Required (min 8 chars) for every platform role except owner. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UpdateOrgEnvironmentDto {
  @IsNumber()
  @IsIn([0, 1])
  environmentClass!: number;

  @IsOptional()
  @IsBoolean()
  sandboxSkipEmailOtp?: boolean;

  @IsOptional()
  @IsBoolean()
  sandboxSkipSmsOtp?: boolean;

  @IsOptional()
  @IsBoolean()
  sandboxRelaxPassword?: boolean;
}

export class LabsSqlDto {
  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  sql!: string;
}
