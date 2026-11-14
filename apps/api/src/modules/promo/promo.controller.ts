import { Body, Controller, Get, Post } from "@nestjs/common";
import {
  IsArray,
  IsOptional,
  IsString,
  MinLength,
} from "class-validator";
import type { JwtPayload } from "@cullinos/auth";
import { CurrentUser, OrgId, RequireModule } from "../../common/decorators";
import { RequirePermissions } from "../../common/decorators/permissions.decorator";
import { PromoService } from "./promo.service";

class SendCampaignDto {
  @IsString()
  @MinLength(1)
  subject!: string;

  @IsString()
  @MinLength(1)
  body!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  customerIds?: string[];
}

class SendSmsCampaignDto {
  @IsString()
  @MinLength(1)
  body!: string;

  @IsOptional()
  @IsString()
  scheduledAt?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  customerIds?: string[];
}

@Controller("promo")
@RequirePermissions("customer:update", "settings:update")
export class PromoController {
  constructor(private service: PromoService) {}

  @Get("recipients/customers")
  listCustomers(@OrgId() orgId: string) {
    return this.service.listCustomerRecipients(orgId);
  }

  @Post("campaigns")
  sendCampaign(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SendCampaignDto,
  ) {
    return this.service.sendCustomerCampaign(
      orgId,
      user.sub,
      dto.subject,
      dto.body,
      dto.customerIds,
    );
  }

  @Get("recipients/sms")
  @RequireModule("sms")
  listSmsRecipients(@OrgId() orgId: string) {
    return this.service.listSmsRecipients(orgId);
  }

  @Get("sms-campaigns")
  @RequireModule("sms")
  listSmsCampaigns(@OrgId() orgId: string) {
    return this.service.listSmsCampaigns(orgId);
  }

  @Post("sms-campaigns")
  @RequireModule("sms")
  sendSmsCampaign(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SendSmsCampaignDto,
  ) {
    return this.service.sendSmsCampaign(orgId, user.sub, dto.body, dto.customerIds);
  }

  @Post("sms-campaigns/draft")
  @RequireModule("sms")
  saveSmsDraft(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SendSmsCampaignDto,
  ) {
    return this.service.saveSmsDraft(orgId, user.sub, dto.body, dto.customerIds ?? []);
  }

  @Post("sms-campaigns/schedule")
  @RequireModule("sms")
  scheduleSms(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SendSmsCampaignDto,
  ) {
    return this.service.scheduleSmsCampaign(orgId, user.sub, dto.body, dto.scheduledAt ?? "", dto.customerIds);
  }
}
