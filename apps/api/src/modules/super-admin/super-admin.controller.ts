import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from "class-validator";
import type { JwtPayload } from "@cullinos/auth";
import { BUSINESS_TYPES } from "@cullinos/shared";
import {
  CurrentUser,
  PlatformScope,
  Public,
  RequirePlatformPermission,
  RequiresApproval,
  SkipStepUp,
} from "../../common/decorators";
import type { EffectiveAccess, ScopedGrant } from "../platform-iam/platform-access.util";
import { AuditService } from "../audit/audit.service";
import { MailService } from "../mail/mail.service";
import { SuperAdminGuard } from "../marketing/guards/super-admin.guard";
import { PlatformConfigService } from "../platform-config/platform-config.service";
import { Msg91Service } from "../sms/msg91.service";
import { WhatsappService } from "../sms/whatsapp.service";
import { SuperAdminService } from "./super-admin.service";
import { RefreshCookieInterceptor } from "../auth/refresh-cookie.interceptor";
import { LabsSqlDto, SuperAdminLoginDto, UpdateOrgEnvironmentDto } from "./dto/super-admin.dto";

class VerifyOtpDto {
  @IsString()
  challengeToken!: string;

  @IsString()
  @Length(6, 6)
  otp!: string;
}

class ResendOtpDto {
  @IsString()
  challengeToken!: string;
}

class SetEntitlementDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  module!: string;

  @IsBoolean()
  enabled!: boolean;
}

class SuspendDto {
  /** Required for every platform role except owner. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

class ImpersonateDto {
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(40)
  grantId?: string;

  /** Required (min 8 chars) for every platform role except owner, when no grant is used. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

const RESTAURANT_SIZES = ["small", "medium", "large"] as const;

class OnboardRestaurantDto {
  @IsString()
  @MinLength(2)
  companyName!: string;

  @IsString()
  planSlug!: string;

  @IsEmail()
  ownerEmail!: string;

  @IsString()
  @IsOptional()
  ownerName?: string;

  @IsString()
  @MinLength(8)
  @MaxLength(20)
  ownerPhone!: string;

  @IsString()
  @IsOptional()
  @MaxLength(80)
  city?: string;

  @IsString()
  @IsOptional()
  @MaxLength(300)
  address?: string;

  @IsString()
  @IsOptional()
  @MaxLength(15)
  gstin?: string;

  @IsString()
  @IsOptional()
  outletName?: string;

  @IsString()
  @IsOptional()
  @IsIn([...BUSINESS_TYPES])
  businessType?: string;

  @IsOptional()
  @IsString()
  @IsIn([...RESTAURANT_SIZES])
  restaurantSize?: string | null;

  @IsOptional()
  @IsDateString()
  trialEndsAt?: string;
}

class SetTrialDto {
  @IsDateString()
  trialEndsAt!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(40)
  ticketId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

class ComplimentarySubscriptionDto {
  @IsString()
  @MinLength(1)
  planId!: string;

  @IsDateString()
  periodEnd!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(40)
  ticketId!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}

class UpdatePlanModulesDto {
  @IsArray()
  @IsString({ each: true })
  modules!: string[];
}

class CreatePlanDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsString()
  @MinLength(2)
  slug!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  priceMonthly?: number;

  @IsOptional()
  @IsNumber()
  priceYearly?: number;

  @IsOptional()
  @IsNumber()
  maxOutlets?: number;

  @IsOptional()
  @IsNumber()
  maxTerminals?: number;

  @IsOptional()
  @IsNumber()
  maxUsers?: number;

  @IsOptional()
  @IsIn(["public", "private"])
  visibility?: "public" | "private";

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  modules?: string[];
}

class UpdatePlanDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsNumber()
  priceMonthly?: number;

  @IsOptional()
  @IsNumber()
  priceYearly?: number;

  @IsOptional()
  @IsNumber()
  maxOutlets?: number;

  @IsOptional()
  @IsNumber()
  maxTerminals?: number;

  @IsOptional()
  @IsNumber()
  maxUsers?: number;

  @IsOptional()
  @IsIn(["public", "private"])
  visibility?: "public" | "private";

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsNumber()
  sortOrder?: number;
}

class UpdateSettingsGroupDto {
  @IsObject()
  values!: Record<string, string>;
}

class Msg91TestDto {
  @IsOptional()
  @IsString()
  phone?: string;
}

class SmtpTestDto {
  @IsOptional()
  @IsString()
  @IsEmail()
  to?: string;
}

class WhatsappTestDto {
  @IsString()
  @MinLength(8)
  @MaxLength(20)
  phone!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  message!: string;
}

class WhatsappMarketingDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  message!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  phones!: string[];
}

@Controller("super-admin")
@UseGuards(SuperAdminGuard)
export class SuperAdminController {
  constructor(
    private service: SuperAdminService,
    private msg91: Msg91Service,
    private whatsapp: WhatsappService,
    private platformConfig: PlatformConfigService,
    private mail: MailService,
    private audit: AuditService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("login")
  @UseInterceptors(RefreshCookieInterceptor)
  login(@Body() dto: SuperAdminLoginDto) {
    return this.service.login(dto.email, dto.password);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("verify-otp")
  @UseInterceptors(RefreshCookieInterceptor)
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.service.verifyOtp(dto.challengeToken, dto.otp);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("resend-otp")
  resendOtp(@Body() dto: ResendOtpDto) {
    return this.service.resendOtp(dto.challengeToken);
  }

  @Get("analytics/overview")
  @RequirePlatformPermission("dashboard.read")
  analyticsOverview(@Query("range") range?: string) {
    const normalized =
      range === "7d" || range === "90d" || range === "30d" ? range : "30d";
    return this.service.analyticsOverview(normalized);
  }

  @Post("organizations")
  @RequirePlatformPermission("tenants.write")
  @RequiresApproval("tenants.onboard", "Onboard restaurant")
  onboardRestaurant(
    @Body() body: OnboardRestaurantDto,
    @Req() req: { platformAccess?: EffectiveAccess },
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.onboardRestaurant(body, Boolean(req.platformAccess?.isOwner), user.sub);
  }

  @Get("organizations")
  @RequirePlatformPermission("tenants.read")
  @PlatformScope("list")
  listOrganizations(
    @Req() req: { platformScope?: ScopedGrant[] | null },
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("q") q?: string,
    @Query("status") status?: string,
    @Query("planSlug") planSlug?: string,
  ) {
    return this.service.listOrganizations(Number(page) || 1, Math.min(Number(limit) || 20, 200), {
      q,
      status,
      planSlug,
      scope: req.platformScope,
    });
  }

  @Get("organizations/summary")
  @RequirePlatformPermission("tenants.read")
  @PlatformScope("list")
  organizationSummary(@Req() req: { platformScope?: ScopedGrant[] | null }) {
    return this.service.organizationSummary(req.platformScope);
  }

  @Get("organizations/:id")
  @RequirePlatformPermission("tenants.read")
  @PlatformScope("param")
  getOrganization(@Param("id") id: string) {
    return this.service.getOrganization(id);
  }

  @Patch("organizations/:id/environment")
  @RequirePlatformPermission("tenants.write")
  @PlatformScope("param")
  updateOrganizationEnvironment(
    @Param("id") id: string,
    @Body() body: UpdateOrgEnvironmentDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.updateOrganizationEnvironment(id, body, user.sub);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("labs/step-up")
  @RequirePlatformPermission("labs.sql")
  @SkipStepUp()
  startLabsStepUp(@CurrentUser() user: JwtPayload) {
    return this.service.startLabsStepUp(user.sub, user.email);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("labs/step-up/verify")
  @RequirePlatformPermission("labs.sql")
  @SkipStepUp()
  verifyLabsStepUp(@Body() dto: VerifyOtpDto, @CurrentUser() user: JwtPayload) {
    return this.service.verifyLabsStepUp(user.sub, dto.challengeToken, dto.otp);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post("labs/sql")
  @RequirePlatformPermission("labs.sql")
  runLabsSql(
    @Body() body: LabsSqlDto,
    @CurrentUser() user: JwtPayload,
    @Headers("x-step-up-token") stepUpToken?: string,
  ) {
    this.service.assertLabsStepUp(user.sub, stepUpToken);
    return this.service.runLabsSql(body.sql, user.email);
  }

  @Get("labs/sql-audits")
  @RequirePlatformPermission("labs.sql")
  listLabsSqlAudits(@Query("limit") limit?: string) {
    return this.service.listLabsSqlAudits(Number(limit) || 50);
  }

  @Get("organizations/:id/users")
  @RequirePlatformPermission("tenants.read")
  @PlatformScope("param")
  listOrganizationUsers(@Param("id") id: string) {
    return this.service.listOrganizationUsers(id);
  }

  @Post("organizations/:id/users/:userId/reset-password")
  @RequirePlatformPermission("tenant_users.manage")
  @PlatformScope("param")
  resetOrganizationUserPassword(
    @Param("id") id: string,
    @Param("userId") userId: string,
    @CurrentUser() user: JwtPayload,
    @Req() req: { platformAccess?: EffectiveAccess },
  ) {
    return this.service.resetOrganizationUserPassword(
      id,
      userId,
      user.sub,
      Boolean(req.platformAccess?.isOwner),
    );
  }

  @Patch("organizations/:id/users/:userId/deactivate")
  @RequirePlatformPermission("tenant_users.manage")
  @PlatformScope("param")
  deactivateOrganizationUser(
    @Param("id") id: string,
    @Param("userId") userId: string,
    @CurrentUser() user: JwtPayload,
    @Body() body?: { reason?: string },
  ) {
    return this.service.deactivateOrganizationUser(id, userId, user.sub, body?.reason);
  }

  @Patch("organizations/:id/users/:userId/activate")
  @RequirePlatformPermission("tenant_users.manage")
  @PlatformScope("param")
  activateOrganizationUser(
    @Param("id") id: string,
    @Param("userId") userId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.activateOrganizationUser(id, userId, user.sub);
  }

  @Patch("organizations/:id/entitlements")
  @RequirePlatformPermission("subscriptions.manage")
  @PlatformScope("param")
  @RequiresApproval("tenants.entitlements", "Change tenant entitlements")
  setEntitlement(@Param("id") id: string, @Body() body: SetEntitlementDto) {
    return this.service.setEntitlement(id, body.module, body.enabled);
  }

  @Post("organizations/:id/impersonate")
  @RequirePlatformPermission("tenants.impersonate")
  @PlatformScope("param")
  impersonate(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: ImpersonateDto,
  ) {
    return this.service.impersonateOrganization(id, user.sub, dto.grantId, dto.reason, user.platformRole);
  }

  @Get("audit-logs")
  @RequirePlatformPermission("audit.read")
  listAuditLogs(
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("organizationId") organizationId?: string,
    @Query("action") action?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    return this.service.listAuditLogs(Number(page) || 1, Number(limit) || 50, organizationId, {
      action,
      from,
      to,
    });
  }

  @Get("users")
  @RequirePlatformPermission("tenants.read")
  listPlatformUsers(
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("organizationId") organizationId?: string,
    @Query("status") status?: string,
    @Query("q") q?: string,
  ) {
    return this.service.listPlatformUsers({
      page: Number(page) || 1,
      limit: Number(limit) || 50,
      organizationId,
      status,
      q,
    });
  }

  @Delete("organizations/:id")
  @RequirePlatformPermission("tenants.delete")
  @RequiresApproval("tenants.delete", "Delete tenant")
  deleteOrganization(@Param("id") id: string) {
    return this.service.deleteOrganization(id);
  }

  @Get("tenants")
  @RequirePlatformPermission("tenants.read")
  listTenants() {
    return this.service.listTenants();
  }

  @Patch("organizations/:id/suspend")
  @RequirePlatformPermission("tenants.suspend")
  @PlatformScope("param")
  @RequiresApproval("tenants.suspend", "Suspend tenant")
  suspendOrganization(
    @Param("id") id: string,
    @Body() body: SuspendDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.suspendTenant(id, body.reason, user.sub, user.platformRole);
  }

  @Patch("organizations/:id/activate")
  @RequirePlatformPermission("tenants.suspend")
  @PlatformScope("param")
  @RequiresApproval("tenants.reactivate", "Reactivate tenant")
  activateOrganization(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.service.reactivateTenant(id, user.sub);
  }

  @Patch("organizations/:id/outlets/:outletId/archive")
  @RequirePlatformPermission("tenants.write")
  @PlatformScope("param")
  archiveOutlet(@Param("id") id: string, @Param("outletId") outletId: string) {
    return this.service.archiveOutlet(id, outletId);
  }

  @Delete("organizations/:id/outlets/:outletId")
  @RequirePlatformPermission("tenants.write")
  @PlatformScope("param")
  @RequiresApproval("outlets.delete", "Delete outlet")
  deleteOutlet(@Param("id") id: string, @Param("outletId") outletId: string) {
    return this.service.deleteOutlet(id, outletId);
  }

  @Patch("organizations/:id/trial")
  @RequirePlatformPermission("tenants.write")
  @PlatformScope("param")
  setTrialEnd(
    @Param("id") id: string,
    @Body() body: SetTrialDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.setTrialEnd(id, body.trialEndsAt, user.sub, {
      ticketId: body.ticketId,
      note: body.note,
    });
  }

  @Post("organizations/:id/subscription/complimentary")
  @RequirePlatformPermission("subscriptions.manage")
  @PlatformScope("param")
  @RequiresApproval("subscriptions.change", "Activate subscription without payment")
  activateComplimentary(
    @Param("id") id: string,
    @Body() body: ComplimentarySubscriptionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.activateComplimentarySubscription(id, body, user.sub);
  }

  @Put("organizations/:id/subscription")
  @RequirePlatformPermission("subscriptions.manage")
  @PlatformScope("param")
  @RequiresApproval("subscriptions.change", "Change tenant subscription")
  manageSubscription(
    @Param("id") id: string,
    @Body()
    body: {
      planId?: string;
      planSlug?: string;
      status: string;
      trialEndsAt?: string | null;
      currentPeriodEnd?: string | null;
      graceUntil?: string | null;
    },
  ) {
    return this.service.manageSubscription(id, body);
  }

  @Post("organizations/:id/subscription/collect")
  @RequirePlatformPermission("subscriptions.manage")
  @PlatformScope("param")
  collectSubscription(@Param("id") id: string) {
    return this.service.collectSubscription(id);
  }

  @Get("plans")
  @RequirePlatformPermission("plans.read")
  listPlans(@Query("visibility") visibility?: string) {
    const filter =
      visibility === "public" || visibility === "private" ? visibility : undefined;
    return this.service.listPlans(filter);
  }

  @Post("plans/sync-razorpay")
  @RequirePlatformPermission("plans.manage")
  syncPlansToRazorpay() {
    return this.service.syncPlansToRazorpay();
  }

  @Post("plans")
  @RequirePlatformPermission("plans.manage")
  @RequiresApproval("plans.create", "Create plan")
  createPlan(@Body() body: CreatePlanDto) {
    return this.service.createPlan(body);
  }

  @Patch("plans/:id")
  @RequirePlatformPermission("plans.manage")
  @RequiresApproval("plans.update", "Change plan price or limits")
  updatePlan(@Param("id") id: string, @Body() body: UpdatePlanDto) {
    return this.service.updatePlan(id, body);
  }

  @Delete("plans/:id")
  @RequirePlatformPermission("plans.manage")
  deactivatePlan(@Param("id") id: string) {
    return this.service.deactivatePlan(id);
  }

  @Patch("plans/:id/modules")
  @RequirePlatformPermission("plans.manage")
  updatePlanModules(@Param("id") id: string, @Body() body: UpdatePlanModulesDto) {
    return this.service.updatePlanModules(id, body.modules);
  }

  @Get("sms-status")
  @RequirePlatformPermission("health.read")
  smsStatus() {
    return this.msg91.status();
  }

  @Get("settings")
  @RequirePlatformPermission("settings.manage")
  getSettings() {
    return this.platformConfig.getStatus();
  }

  @Put("settings/:group")
  @RequirePlatformPermission("settings.manage")
  @RequiresApproval("settings.update", "Change platform settings / integration keys", {
    sensitiveBody: true,
  })
  async updateSettingsGroup(
    @Param("group") group: string,
    @Body() body: UpdateSettingsGroupDto,
    @Req() req: { user?: { sub?: string; email?: string; organizationId?: string } },
  ) {
    const updatedBy = req.user?.email ?? req.user?.sub;
    const result = await this.platformConfig.upsertGroup(group, body.values ?? {}, updatedBy);
    if (req.user?.organizationId) {
      // Key names only: values (including secrets) never go into the audit trail.
      await this.audit.log({
        organizationId: req.user.organizationId,
        userId: req.user.sub,
        action: "platform.settings_update",
        entityType: "platform_settings",
        entityId: group,
        metadata: { keys: Object.keys(body.values ?? {}) },
      });
    }
    return result;
  }

  @Post("settings/smtp/test")
  @RequirePlatformPermission("settings.manage")
  testSmtp(@Body() body: SmtpTestDto) {
    return this.mail.testSmtp(body.to);
  }

  @Post("settings/msg91/test")
  @RequirePlatformPermission("settings.manage")
  testMsg91(@Body() body: Msg91TestDto) {
    return this.msg91.testConfig(body.phone);
  }

  @Post("settings/whatsapp/test")
  @RequirePlatformPermission("settings.manage")
  testWhatsapp(@Body() body: WhatsappTestDto) {
    return this.whatsapp.testConnection(body.phone, body.message);
  }

  @Post("settings/whatsapp/marketing")
  @RequirePlatformPermission("settings.manage")
  sendWhatsappMarketing(@Body() body: WhatsappMarketingDto) {
    return this.whatsapp.sendMarketingDraft(body.phones, body.message);
  }

  @Patch("tenants/:id/suspend")
  @RequirePlatformPermission("tenants.suspend")
  @PlatformScope("param")
  @RequiresApproval("tenants.suspend", "Suspend tenant")
  suspend(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.service.suspendTenant(id, undefined, user.sub);
  }

  @Patch("tenants/:id/reactivate")
  @RequirePlatformPermission("tenants.suspend")
  @PlatformScope("param")
  @RequiresApproval("tenants.reactivate", "Reactivate tenant")
  reactivate(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.service.reactivateTenant(id, user.sub);
  }

  @Get("health")
  @RequirePlatformPermission("health.read")
  health() {
    return this.service.health();
  }
}
