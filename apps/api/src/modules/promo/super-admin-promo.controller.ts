import { Body, Controller, Get, Post, Query, UseGuards } from "@nestjs/common";
import {
  IsArray,
  IsOptional,
  IsString,
  MinLength,
} from "class-validator";
import type { JwtPayload } from "@cullinos/auth";
import { CurrentUser, RequirePlatformPermission } from "../../common/decorators";
import { SuperAdminGuard } from "../marketing/guards/super-admin.guard";
import { PromoService } from "./promo.service";

class SendOwnerCampaignDto {
  @IsString()
  @MinLength(1)
  subject!: string;

  @IsString()
  @MinLength(1)
  body!: string;

  @IsOptional()
  @IsString()
  scheduledAt?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  ownerUserIds?: string[];
}

@Controller("super-admin/promo")
@UseGuards(SuperAdminGuard)
@RequirePlatformPermission("promo.send")
export class SuperAdminPromoController {
  constructor(private service: PromoService) {}

  @Get("recipients/owners")
  listOwners() {
    return this.service.listOwnerRecipients();
  }

  @Get("campaigns")
  listCampaigns(@Query("page") page?: string, @Query("limit") limit?: string) {
    return this.service.listOwnerCampaigns(Number(page) || 1, Number(limit) || 20);
  }

  @Post("campaigns")
  sendCampaign(@CurrentUser() user: JwtPayload, @Body() dto: SendOwnerCampaignDto) {
    return this.service.sendOwnerCampaign(user.sub, dto.subject, dto.body, dto.ownerUserIds);
  }

  @Post("campaigns/draft")
  saveDraft(@CurrentUser() user: JwtPayload, @Body() dto: SendOwnerCampaignDto) {
    return this.service.saveOwnerDraft(user.sub, dto.subject, dto.body, dto.ownerUserIds ?? []);
  }

  @Post("campaigns/schedule")
  schedule(@CurrentUser() user: JwtPayload, @Body() dto: SendOwnerCampaignDto & { scheduledAt?: string }) {
    return this.service.scheduleOwnerCampaign(
      user.sub,
      dto.subject,
      dto.body,
      dto.scheduledAt ?? "",
      dto.ownerUserIds,
    );
  }
}
