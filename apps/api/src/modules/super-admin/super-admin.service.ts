import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes } from "crypto";
import { hashPassword, verifyPassword } from "@cullinos/auth";
import { DEFAULT_TRIAL_DAYS } from "@cullinos/shared";
import { Prisma, PrismaClient } from "@prisma/client";
import { generateTemporaryPassword, temporaryPasswordPayload } from "../../common/generate-password";
import { invalidGstin } from "../../common/gstin.util";
import { invalidCustomerPhone } from "../../common/phone.util";
import { AccountStatusGuard } from "../../common/account-status.guard";
import { PrismaService } from "../../prisma/prisma.service";
import { WebsocketGateway } from "../../websocket/websocket.gateway";
import { AuthService } from "../auth/auth.service";
import { SessionTokensService } from "../auth/session-tokens.service";
import { MailService } from "../mail/mail.service";
import { Msg91Service } from "../sms/msg91.service";
import {
  smsOwnerCredentials,
  smsPasswordReset,
} from "../sms/sms-templates";
import { TenantProvisioningService } from "../organizations/tenant-provisioning.service";
import { assertTrialEnd } from "../organizations/trial.util";
import { SaasBillingService } from "../subscriptions/saas-billing.service";
import {
  TENANT_ENV_LIVE,
  TENANT_ENV_SANDBOX,
  sandboxAllowsRelaxedPassword,
} from "../../common/sandbox-access.util";
import {
  LABS_SQL_MAX_ROWS,
  LABS_SQL_PREVIEW_CHARS,
  LABS_SQL_TIMEOUT_MS,
  assertSelectOnlySql,
} from "./labs-sql.util";
import { requiresActionTicket } from "../../common/platform-permissions";
import { orgWhereForGrants, type ScopedGrant } from "../platform-iam/platform-access.util";
import { summarizeOrgCounts } from "./org-summary.util";

const MAX_COMPLIMENTARY_DAYS = 3 * 366;

type OrgListFilters = {
  q?: string;
  status?: string;
  planSlug?: string;
  /** Region / tenant-set grants of a scoped staff member; null or empty = all tenants. */
  scope?: ScopedGrant[] | null;
};

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function dateKey(d: Date): string {
  return startOfUtcDay(d).toISOString().slice(0, 10);
}

function buildDaySeries(days: number, start: Date): string[] {
  const keys: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + i);
    keys.push(dateKey(d));
  }
  return keys;
}

/** Rkyves' own org (holds platform staff): not a tenant, so never in SaaS metrics. */
const PLATFORM_ORG_SLUG = "rkyves-platform";
const TENANT_ORG_WHERE = { deletedAt: null, slug: { not: PLATFORM_ORG_SLUG } };
/** Trials have not paid, so they are not recurring revenue. */
const PAYING_SUB_STATUSES: string[] = ["active", "past_due"];

@Injectable()
export class SuperAdminService implements OnModuleDestroy {
  private labsClient: PrismaClient | null = null;

  async onModuleDestroy() {
    await this.labsClient?.$disconnect();
  }

  constructor(
    private prisma: PrismaService,
    private provisioning: TenantProvisioningService,
    private saas: SaasBillingService,
    private mail: MailService,
    private auth: AuthService,
    private msg91: Msg91Service,
    private sessions: SessionTokensService,
    private accountStatus: AccountStatusGuard,
    private sockets: WebsocketGateway,
  ) {}

  private adminAppUrl(): string {
    return (
      process.env.ADMIN_URL?.replace(/\/$/, "") ||
      process.env.ADMIN_APP_URL?.replace(/\/$/, "") ||
      "https://admin.cullinos.com"
    );
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: email.trim(), mode: "insensitive" },
        status: "active",
        isSuperAdmin: true,
        deletedAt: null,
      },
    });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      if (user) await this.auditPlatformLogin(user, "platform.login_failed");
      throw new UnauthorizedException("Invalid credentials");
    }
    await this.auditPlatformLogin(user, "platform.login_password_ok");

    const result = await this.auth.startLoginOtp(user.id, user.email);
    if ("requiresOtp" in result) {
      return result;
    }

    return this.toPlatformSession(result);
  }

  async verifyOtp(challengeToken: string, otp: string) {
    const result = await this.auth.verifyLoginOtp(challengeToken, otp);
    const session = this.toPlatformSession(result);
    await this.auditPlatformLogin(
      { id: result.user.id, organizationId: null, email: result.user.email },
      "platform.login_success",
    );
    return session;
  }

  /** Platform logins are audited on the staff user's own org row (Rkyves platform org). */
  private async auditPlatformLogin(
    user: { id: string; organizationId: string | null; email: string },
    action: string,
  ) {
    try {
      const organizationId =
        user.organizationId ??
        (await this.prisma.user.findUnique({ where: { id: user.id }, select: { organizationId: true } }))
          ?.organizationId;
      if (!organizationId) return;
      await this.prisma.auditLog.create({
        data: { organizationId, userId: user.id, action, entityType: "auth", entityId: user.id, metadata: {} },
      });
    } catch {
      // Audit must never block sign-in.
    }
  }

  private toPlatformSession(result: {
    accessToken: string;
    refreshToken: string | null;
    expiresIn: number;
    user: {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      avatarUrl?: string | null;
      isSuperAdmin?: boolean;
      mustChangePassword?: boolean;
      platformRole?: string;
      platformPermissions?: string[];
    };
  }) {
    if (!result.user.isSuperAdmin) {
      throw new UnauthorizedException("Invalid credentials");
    }
    const name = [result.user.firstName, result.user.lastName].filter(Boolean).join(" ");
    return {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
      admin: {
        id: result.user.id,
        email: result.user.email,
        name: name || result.user.email,
        avatarUrl: result.user.avatarUrl ?? null,
        mustChangePassword: result.user.mustChangePassword ?? false,
        platformRole: result.user.platformRole ?? "viewer",
        platformPermissions: result.user.platformPermissions ?? [],
      },
    };
  }

  async resendOtp(challengeToken: string) {
    return this.auth.resendOtp(challengeToken);
  }

  private orgListWhere(filters?: OrgListFilters): Prisma.OrganizationWhereInput {
    const deleted = filters?.status === "deleted";
    const where: Prisma.OrganizationWhereInput = { deletedAt: deleted ? { not: null } : null };
    const q = filters?.q?.trim();
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { slug: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ];
    }
    if (filters?.status && !deleted) {
      where.status = filters.status as never;
    }
    if (filters?.planSlug) {
      where.subscriptions = {
        some: { plan: { slug: filters.planSlug } },
      };
    }
    if (filters?.scope?.length) {
      where.AND = [orgWhereForGrants(filters.scope) as Prisma.OrganizationWhereInput];
    }
    return where;
  }

  private mapOrgSummary(org: {
    id: string;
    name: string;
    slug: string;
    email: string | null;
    status: string;
    createdAt: Date;
    environmentClass: number;
    sandboxSkipEmailOtp: boolean;
    sandboxSkipSmsOtp: boolean;
    sandboxRelaxPassword: boolean;
    subscriptions: Array<{
      status: string;
      trialEndsAt: Date | null;
      currentPeriodEnd: Date | null;
      graceUntil: Date | null;
      cancelledAt: Date | null;
      razorpayShortUrl: string | null;
      razorpaySubId: string | null;
      lastRazorpayPaymentId: string | null;
      isComplimentary?: boolean;
      billingCycle?: string;
      plan: {
        slug: string;
        name: string;
        priceMonthly: { toString(): string } | number;
        priceYearly?: { toString(): string } | number;
      } | null;
    }>;
    _count: { outlets: number; users: number };
  }) {
    const sub = org.subscriptions[0];
    const priceMonthly = sub?.plan?.priceMonthly != null ? Number(sub.plan.priceMonthly) : 0;
    const billingCycle = sub?.billingCycle ?? "monthly";
    // Yearly subscribers contribute a twelfth of the yearly price to MRR.
    const mrr = billingCycle === "yearly" ? Number(sub?.plan?.priceYearly ?? 0) / 12 : priceMonthly;
    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      email: org.email,
      status: org.status,
      isActive: org.status === "active" || org.status === "trial",
      environmentClass: org.environmentClass,
      sandboxSkipEmailOtp: org.sandboxSkipEmailOtp,
      sandboxSkipSmsOtp: org.sandboxSkipSmsOtp,
      sandboxRelaxPassword: org.sandboxRelaxPassword,
      plan: sub?.plan?.slug ?? null,
      planName: sub?.plan?.name ?? null,
      priceMonthly,
      billingCycle,
      mrrContribution: sub && PAYING_SUB_STATUSES.includes(sub.status) ? mrr : 0,
      subscriptionStatus: sub?.status ?? null,
      trialEndsAt: sub?.trialEndsAt?.toISOString() ?? null,
      currentPeriodEnd: sub?.currentPeriodEnd?.toISOString() ?? null,
      autoRenew: Boolean(
        sub?.razorpaySubId && !sub.cancelledAt && ["active", "trial", "past_due"].includes(sub.status),
      ),
      graceUntil: sub?.graceUntil?.toISOString() ?? null,
      checkoutUrl: sub?.razorpayShortUrl ?? null,
      razorpaySubId: sub?.razorpaySubId ?? null,
      lastRazorpayPaymentId: sub?.lastRazorpayPaymentId ?? null,
      isComplimentary: sub?.isComplimentary ?? false,
      outletCount: org._count.outlets,
      userCount: org._count.users,
      createdAt: org.createdAt.toISOString(),
    };
  }

  /** Tenant KPI cards and status-tab counts, within the caller's scope. */
  async organizationSummary(scope?: ScopedGrant[] | null) {
    const scoped: Prisma.OrganizationWhereInput = scope?.length
      ? (orgWhereForGrants(scope) as Prisma.OrganizationWhereInput)
      : {};
    const live: Prisma.OrganizationWhereInput = { ...scoped, deletedAt: null };
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const [byStatus, deleted, outlets, users, newThisMonth, totalAtMonthStart, usersAtMonthStart] =
      await Promise.all([
        this.prisma.organization.groupBy({ by: ["status"], where: live, _count: { _all: true } }),
        this.prisma.organization.count({ where: { ...scoped, deletedAt: { not: null } } }),
        this.prisma.outlet.count({ where: { organization: { is: live } } }),
        this.prisma.user.count({ where: { organization: { is: live } } }),
        this.prisma.organization.count({ where: { ...live, createdAt: { gte: monthStart } } }),
        this.prisma.organization.count({ where: { ...live, createdAt: { lt: monthStart } } }),
        this.prisma.user.count({ where: { organization: { is: live }, createdAt: { lt: monthStart } } }),
      ]);

    return summarizeOrgCounts(byStatus, {
      deleted,
      outlets,
      users,
      newThisMonth,
      totalAtMonthStart,
      usersAtMonthStart,
    });
  }

  async listOrganizations(page = 1, limit = 20, filters?: OrgListFilters) {
    const skip = (page - 1) * limit;
    const where = this.orgListWhere(filters);
    const [organizations, total] = await Promise.all([
      this.prisma.organization.findMany({
        where,
        skip,
        take: limit,
        include: {
          subscriptions: {
            include: { plan: true },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
          _count: { select: { outlets: true, users: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.organization.count({ where }),
    ]);

    return {
      data: organizations.map((org) => this.mapOrgSummary(org)),
      meta: {
        total,
        page,
        limit,
        hasMore: skip + organizations.length < total,
      },
    };
  }

  async getOrganization(id: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id },
      include: {
        subscriptions: {
          include: { plan: true, entitlements: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        outlets: { select: { id: true, name: true, slug: true, status: true } },
        _count: { select: { users: true, outlets: true, orders: true } },
      },
    });
    if (!org) throw new NotFoundException("Organization not found");

    const recentAudit = await this.prisma.auditLog.findMany({
      where: { organizationId: id },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: { user: { select: { id: true, email: true, name: true } } },
    });

    const sub = org.subscriptions[0];
    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      email: org.email,
      phone: org.phone,
      status: org.status,
      businessType: org.businessType,
      restaurantSize: org.restaurantSize,
      city: org.city,
      state: org.state,
      country: org.country,
      timezone: org.timezone,
      currency: org.currency,
      environmentClass: org.environmentClass,
      sandboxSkipEmailOtp: org.sandboxSkipEmailOtp,
      sandboxSkipSmsOtp: org.sandboxSkipSmsOtp,
      sandboxRelaxPassword: org.sandboxRelaxPassword,
      createdAt: org.createdAt.toISOString(),
      updatedAt: org.updatedAt.toISOString(),
      counts: org._count,
      outlets: org.outlets,
      subscription: sub
        ? {
            id: sub.id,
            status: sub.status,
            planId: sub.planId,
            planSlug: sub.plan.slug,
            planName: sub.plan.name,
            priceMonthly: Number(sub.plan.priceMonthly),
            priceYearly: Number(sub.plan.priceYearly),
            billingCycle: sub.billingCycle,
            pendingBillingCycle: sub.pendingBillingCycle,
            trialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
            graceUntil: sub.graceUntil?.toISOString() ?? null,
            currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
            razorpaySubId: sub.razorpaySubId,
            razorpayShortUrl: sub.razorpayShortUrl,
            lastRazorpayPaymentId: sub.lastRazorpayPaymentId,
            isComplimentary: sub.isComplimentary,
            compTicketId: sub.compTicketId,
            entitlements: sub.entitlements,
          }
        : null,
      recentAudit: recentAudit.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        metadata: a.metadata,
        createdAt: a.createdAt.toISOString(),
        user: a.user,
      })),
    };
  }

  async listOrganizationUsers(orgId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException("Organization not found");

    const users = await this.prisma.user.findMany({
      where: { organizationId: orgId },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        status: true,
        isSuperAdmin: true,
        mustChangePassword: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: { include: { role: { select: { slug: true, name: true } } } },
      },
      orderBy: { createdAt: "asc" },
    });

    return users.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      phone: u.phone,
      status: u.status,
      mustChangePassword: u.mustChangePassword,
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
      roles: u.userRoles.map((ur) => ({ slug: ur.role.slug, name: ur.role.name })),
    }));
  }

  async resetOrganizationUserPassword(
    orgId: string,
    userId: string,
    actorUserId?: string,
    revealTemporaryPassword = false,
  ) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: orgId, isSuperAdmin: false },
      include: { organization: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const temporaryPassword = generateTemporaryPassword();
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(temporaryPassword),
        mustChangePassword: !sandboxAllowsRelaxedPassword(user.organization),
      },
    });
    await this.sessions.revokeAllForUser(user.id);

    const adminUrl = this.adminAppUrl();
    const emailSent = await this.mail.sendOwnerCredentials({
      to: user.email,
      ownerName: user.name,
      restaurantName: user.organization.name,
      temporaryPassword,
      adminUrl,
    });

    let smsSent = false;
    if (user.phone) {
      try {
        const sms = await this.msg91.sendTransactionalSms(
          user.phone,
          smsPasswordReset({
            organizationName: user.organization.name,
            email: user.email,
            temporaryPassword,
            adminUrl,
          }),
        );
        smsSent = sms.sent;
      } catch {
        smsSent = false;
      }
    }

    await this.prisma.auditLog.create({
      data: {
        organizationId: orgId,
        userId: actorUserId ?? null,
        action: "reset_password",
        entityType: "user",
        entityId: userId,
        metadata: { email: user.email, emailSent, smsSent },
      },
    });

    return {
      userId: user.id,
      email: user.email,
      emailSent,
      smsSent,
      adminUrl,
      ...temporaryPasswordPayload(revealTemporaryPassword, temporaryPassword),
    };
  }

  async deactivateOrganizationUser(
    orgId: string,
    userId: string,
    actorUserId?: string,
    reason?: string,
  ) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException("Organization not found");

    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: orgId, isSuperAdmin: false },
      include: { userRoles: { include: { role: true } } },
    });
    if (!user) throw new NotFoundException("User not found");

    const isOwner = user.userRoles.some((ur) => ur.role.slug === "owner");
    if (isOwner && user.status === "active") {
      const otherActiveOwners = await this.prisma.user.count({
        where: {
          organizationId: orgId,
          status: "active",
          id: { not: userId },
          userRoles: { some: { role: { slug: "owner" } } },
        },
      });
      if (otherActiveOwners === 0) {
        throw new ForbiddenException(
          "Cannot suspend the last active owner. Assign another owner first.",
        );
      }
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { status: "inactive" },
    });

    await this.prisma.auditLog.create({
      data: {
        organizationId: orgId,
        userId: actorUserId ?? null,
        action: "suspend_user",
        entityType: "user",
        entityId: userId,
        metadata: {
          email: user.email,
          wasOwner: isOwner,
          reason: reason?.trim() || null,
        },
      },
    });

    return {
      id: updated.id,
      email: updated.email,
      status: updated.status,
    };
  }

  async activateOrganizationUser(orgId: string, userId: string, actorUserId?: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException("Organization not found");

    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: orgId, isSuperAdmin: false },
    });
    if (!user) throw new NotFoundException("User not found");

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { status: "active" },
    });

    await this.prisma.auditLog.create({
      data: {
        organizationId: orgId,
        userId: actorUserId ?? null,
        action: "activate_user",
        entityType: "user",
        entityId: userId,
        metadata: { email: user.email },
      },
    });

    return {
      id: updated.id,
      email: updated.email,
      status: updated.status,
    };
  }

  async listAuditLogs(
    page = 1,
    limit = 50,
    organizationId?: string,
    filters?: { action?: string; from?: string; to?: string },
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.AuditLogWhereInput = {};
    if (organizationId) where.organizationId = organizationId;
    if (filters?.action?.trim()) {
      where.action = { contains: filters.action.trim(), mode: "insensitive" };
    }
    if (filters?.from || filters?.to) {
      where.createdAt = {};
      if (filters.from) {
        const from = new Date(filters.from);
        if (!Number.isNaN(from.getTime())) where.createdAt.gte = from;
      }
      if (filters.to) {
        const to = new Date(filters.to);
        if (!Number.isNaN(to.getTime())) {
          to.setHours(23, 59, 59, 999);
          where.createdAt.lte = to;
        }
      }
    }
    const [logs, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, email: true, name: true } },
          organization: { select: { id: true, name: true, slug: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      data: logs.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        metadata: a.metadata,
        createdAt: a.createdAt.toISOString(),
        user: a.user,
        organization: a.organization,
      })),
      meta: { total, page, limit, hasMore: skip + logs.length < total },
    };
  }

  async listPlatformUsers(query: {
    page?: number;
    limit?: number;
    organizationId?: string;
    status?: string;
    q?: string;
  }) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(Math.max(1, query.limit ?? 50), 200);
    const skip = (page - 1) * limit;
    const where: Prisma.UserWhereInput = { isSuperAdmin: false };
    if (query.organizationId) where.organizationId = query.organizationId;
    if (query.status) where.status = query.status as "active" | "inactive" | "invited";
    const q = query.q?.trim();
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q } },
      ];
    }

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ lastLoginAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          status: true,
          lastLoginAt: true,
          createdAt: true,
          organization: { select: { id: true, name: true, slug: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data: users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        status: u.status,
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        createdAt: u.createdAt.toISOString(),
        organization: u.organization,
      })),
      meta: { total, page, limit, hasMore: skip + users.length < total },
    };
  }

  /**
   * Audited 45-minute session into the tenant owner. No support ticket.
   * The access token has no refresh token and no grant id.
   */
  private async openTenantDirect(
    orgId: string,
    impersonatedBy: string,
    reason?: string,
    platformRole?: string,
  ) {
    const trimmedReason = reason?.trim() ?? "";
    if (requiresActionTicket(platformRole) && trimmedReason.length < 8) {
      throw new BadRequestException("A support reason (min 8 chars) is required");
    }
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException("Organization not found");
    if (org.status === "suspended") {
      throw new BadRequestException("Cannot impersonate a suspended organization");
    }

    let target = await this.prisma.user.findFirst({
      where: {
        organizationId: orgId,
        status: "active",
        isSuperAdmin: false,
        userRoles: { some: { role: { slug: "owner" } } },
      },
      include: { organization: true },
    });
    if (!target) {
      target = await this.prisma.user.findFirst({
        where: { organizationId: orgId, status: "active", isSuperAdmin: false },
        include: { organization: true },
        orderBy: { createdAt: "asc" },
      });
    }
    if (!target) throw new NotFoundException("No active user found to impersonate");

    const session = await this.auth.issueImpersonationSession(target, impersonatedBy, 45 * 60, {
      accessLevel: "full",
    });
    const code = randomBytes(32).toString("hex");
    const codeHash = createHash("sha256").update(code).digest("hex");
    const reasonText = trimmedReason.slice(0, 500) || null;
    await this.prisma.impersonationHandoff.create({
      data: {
        organizationId: orgId,
        createdByUserId: impersonatedBy,
        targetUserId: target.id,
        codeHash,
        accessToken: session.accessToken,
        reason: reasonText,
        expiresAt: new Date(session.expiresAt),
      },
    });
    const adminUrl = `${this.adminAppUrl()}/?impersonationCode=${encodeURIComponent(code)}`;
    await this.prisma.auditLog.create({
      data: {
        organizationId: orgId,
        userId: impersonatedBy,
        action: "impersonate_start",
        entityType: "organization",
        entityId: orgId,
        metadata: {
          targetUserId: target.id,
          reason: reasonText,
          expiresAt: session.expiresAt,
          handoff: true,
          direct: true,
          accessLevel: "full",
        },
      },
    });
    return {
      expiresIn: session.expiresIn,
      expiresAt: session.expiresAt,
      refreshToken: null as string | null,
      handoffCode: code,
      adminUrl,
      accessLevel: "full" as const,
      grantExpiresAt: session.expiresAt,
      organization: { id: org.id, name: org.name, slug: org.slug },
      user: { id: target.id, email: target.email, name: target.name },
    };
  }

  async setEntitlement(orgId: string, module: string, enabled: boolean) {
    const moduleKey = module.trim();
    if (!moduleKey) throw new BadRequestException("Module is required");
    const subscription = await this.prisma.subscription.findFirst({
      where: { organizationId: orgId },
      orderBy: { createdAt: "desc" },
    });
    if (!subscription) throw new NotFoundException("No subscription");
    return this.prisma.subscriptionEntitlement.upsert({
      where: { subscriptionId_module: { subscriptionId: subscription.id, module: moduleKey } },
      create: { subscriptionId: subscription.id, module: moduleKey, enabled, overridden: true },
      update: { enabled, overridden: true },
    });
  }

  async impersonateOrganization(
    orgId: string,
    impersonatedBy: string,
    grantId?: string,
    reason?: string,
    platformRole?: string,
  ) {
    if (!grantId) return this.openTenantDirect(orgId, impersonatedBy, reason, platformRole);
    const grant = await this.prisma.tenantAccessGrant.findUnique({
      where: { id: grantId },
      include: { ticket: { select: { id: true, seq: true, subject: true } } },
    });
    const now = Date.now();
    if (
      !grant ||
      grant.userId !== impersonatedBy ||
      grant.organizationId !== orgId ||
      grant.status !== "active" ||
      !grant.expiresAt ||
      grant.expiresAt.getTime() <= now
    ) {
      throw new ForbiddenException("An approved, active tenant access grant is required");
    }
    const remainingSeconds = Math.floor((grant.expiresAt.getTime() - now) / 1000);
    if (remainingSeconds < 60) {
      throw new ForbiddenException("This access grant is about to expire; request a new one");
    }
    const employee = await this.prisma.platformEmployee.findUnique({
      where: { userId: impersonatedBy },
      select: { employeeCode: true },
    });
    const trimmedReason = `${grant.ticket ? `Ticket #${grant.ticket.seq}: ` : ""}${grant.justification}`.slice(0, 500);

    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException("Organization not found");
    if (org.status === "suspended") {
      throw new BadRequestException("Cannot impersonate a suspended organization");
    }

    let target = await this.prisma.user.findFirst({
      where: {
        organizationId: orgId,
        status: "active",
        isSuperAdmin: false,
        userRoles: { some: { role: { slug: "owner" } } },
      },
      include: { organization: true },
    });

    if (!target) {
      target = await this.prisma.user.findFirst({
        where: { organizationId: orgId, status: "active", isSuperAdmin: false },
        include: { organization: true },
        orderBy: { createdAt: "asc" },
      });
    }

    if (!target) {
      throw new NotFoundException("No active user found to impersonate");
    }

    const session = await this.auth.issueImpersonationSession(
      target,
      impersonatedBy,
      Math.min(45 * 60, remainingSeconds),
      {
        grantId: grant.id,
        ticketId: grant.ticketId ?? undefined,
        employeeCode: employee?.employeeCode ?? null,
        accessLevel: grant.accessLevel,
      },
    );
    await this.prisma.tenantAccessGrant.update({
      where: { id: grant.id },
      data: { lastUsedAt: new Date() },
    });
    const adminBase = this.adminAppUrl();

    const code = randomBytes(32).toString("hex");
    const codeHash = createHash("sha256").update(code).digest("hex");

    await this.prisma.impersonationHandoff.create({
      data: {
        organizationId: orgId,
        createdByUserId: impersonatedBy,
        targetUserId: target.id,
        codeHash,
        accessToken: session.accessToken,
        reason: trimmedReason,
        expiresAt: new Date(session.expiresAt),
      },
    });

    const adminUrl = `${adminBase}/?impersonationCode=${encodeURIComponent(code)}`;

    await this.prisma.auditLog.create({
      data: {
        organizationId: orgId,
        userId: impersonatedBy,
        action: "impersonate_start",
        entityType: "organization",
        entityId: orgId,
        metadata: {
          targetUserId: target.id,
          reason: trimmedReason,
          expiresAt: session.expiresAt,
          handoff: true,
          grantId: grant.id,
          ticketId: grant.ticketId,
          employeeCode: employee?.employeeCode ?? null,
          accessLevel: grant.accessLevel,
        },
      },
    });

    return {
      expiresIn: session.expiresIn,
      expiresAt: session.expiresAt,
      refreshToken: null as string | null,
      handoffCode: code,
      adminUrl,
      accessLevel: grant.accessLevel,
      grantExpiresAt: grant.expiresAt.toISOString(),
      organization: { id: org.id, name: org.name, slug: org.slug },
      user: { id: target.id, email: target.email, name: target.name },
    };
  }

  listTenants() {
    return this.prisma.organization.findMany({
      include: { subscriptions: { include: { plan: true } }, outlets: true },
      orderBy: { createdAt: "desc" },
    });
  }

  async suspendTenant(
    id: string,
    reason?: string,
    actorUserId?: string,
    platformRole?: string,
  ) {
    const trimmedReason = reason?.trim() ?? "";
    if (requiresActionTicket(platformRole) && !trimmedReason) {
      throw new BadRequestException("A suspension reason is required");
    }
    const storedReason = trimmedReason || null;
    const org = await this.prisma.organization.update({
      where: { id },
      data: { status: "suspended" },
    });
    const users = await this.prisma.user.findMany({
      where: { organizationId: id, isSuperAdmin: false },
      select: { id: true },
    });
    for (const user of users) {
      await this.sessions.revokeAllForUser(user.id);
    }
    this.accountStatus.invalidateOrganization(id);
    this.sockets.disconnectOrganization(id);
    await this.prisma.auditLog.create({
      data: {
        organizationId: id,
        userId: actorUserId ?? null,
        action: "suspend",
        entityType: "organization",
        entityId: id,
        metadata: { reason: storedReason },
      },
    });
    return org;
  }

  async archiveOutlet(orgId: string, outletId: string) {
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outletId, organizationId: orgId } });
    if (!outlet) throw new NotFoundException("Outlet not found");
    return this.prisma.outlet.update({
      where: { id: outletId },
      data: { status: "inactive" },
      select: { id: true, name: true, status: true },
    });
  }

  async deleteOutlet(orgId: string, outletId: string) {
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outletId, organizationId: orgId } });
    if (!outlet) throw new NotFoundException("Outlet not found");
    const orders = await this.prisma.order.count({ where: { outletId, organizationId: orgId } });
    if (orders > 0) {
      throw new ConflictException("This outlet has orders. Archive it instead.");
    }
    try {
      await this.prisma.outlet.delete({ where: { id: outletId } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
        throw new ConflictException("This outlet is still in use. Archive it instead.");
      }
      throw err;
    }
    return { deleted: true, id: outletId };
  }

  async reactivateTenant(id: string, actorUserId?: string) {
    // Back to trial if the subscription still is one; "active" would lose the trial state.
    const sub = await this.prisma.subscription.findFirst({
      where: { organizationId: id },
      orderBy: { createdAt: "desc" },
      select: { status: true },
    });
    const org = await this.prisma.organization.update({
      where: { id },
      data: { status: sub?.status === "trial" ? "trial" : "active" },
    });
    await this.prisma.auditLog.create({
      data: {
        organizationId: id,
        userId: actorUserId ?? null,
        action: "activate",
        entityType: "organization",
        entityId: id,
        metadata: {},
      },
    });
    return org;
  }

  /** Set or extend a tenant trial. Revives expired trials; a suspended org returns to `trial`. */
  /** The ticket justifying a billing override must exist and belong to this tenant. */
  private async assertTenantTicket(orgId: string, ticketId: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      select: { id: true, seq: true, organizationId: true },
    });
    if (!ticket || ticket.organizationId !== orgId) {
      throw new BadRequestException("Pick a support ticket raised for this tenant");
    }
    return ticket;
  }

  async setTrialEnd(
    id: string,
    trialEndsAtInput: string,
    actorUserId?: string,
    ref?: { ticketId: string; note?: string },
  ) {
    const trialEndsAt = assertTrialEnd(trialEndsAtInput);
    const org = await this.prisma.organization.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!org) throw new NotFoundException("Organization not found");
    if (!ref?.ticketId) throw new BadRequestException("A support ticket is required to extend a trial");
    const ticket = await this.assertTenantTicket(id, ref.ticketId);
    const note = ref.note?.trim() || null;
    const sub = await this.prisma.subscription.findFirst({
      where: { organizationId: id },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, trialEndsAt: true, isComplimentary: true, currentPeriodEnd: true },
    });
    if (!sub) throw new BadRequestException("Tenant has no subscription to extend");
    const compExpired = sub.isComplimentary && (!sub.currentPeriodEnd || sub.currentPeriodEnd.getTime() <= Date.now());
    if (sub.status === "active" && !compExpired) {
      throw new BadRequestException("Tenant is on an active subscription; there is no trial to extend");
    }

    await this.prisma.$transaction([
      this.prisma.subscription.update({
        where: { id: sub.id },
        data: { status: "trial", trialEndsAt, currentPeriodEnd: trialEndsAt, isComplimentary: false },
      }),
      this.prisma.organization.update({
        where: { id },
        data: { status: "trial" },
      }),
      this.prisma.auditLog.create({
        data: {
          organizationId: id,
          userId: actorUserId ?? null,
          action: "trial.extended",
          entityType: "subscription",
          entityId: sub.id,
          metadata: {
            previousTrialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
            previousStatus: sub.status,
            previousOrgStatus: org.status,
            trialEndsAt: trialEndsAt.toISOString(),
            ticketId: ticket.id,
            note,
          },
        },
      }),
      this.prisma.supportTicketComment.create({
        data: {
          ticketId: ticket.id,
          authorId: actorUserId ?? null,
          body: `Trial extended to ${trialEndsAt.toISOString().slice(0, 10)}.${note ? `\n${note}` : ""}`,
          isInternal: true,
        },
      }),
    ]);
    return { organizationId: id, trialEndsAt: trialEndsAt.toISOString(), status: "trial" as const };
  }

  async activateComplimentarySubscription(
    orgId: string,
    input: { planId: string; periodEnd: string; ticketId: string; reason: string },
    actorUserId?: string,
  ) {
    const org = await this.prisma.organization.findFirst({
      where: { id: orgId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!org) throw new NotFoundException("Organization not found");
    const ticket = await this.assertTenantTicket(orgId, input.ticketId);
    const plan = await this.prisma.plan.findUnique({ where: { id: input.planId } });
    if (!plan || !plan.isActive) throw new BadRequestException("Pick an active plan");

    const periodEnd = new Date(input.periodEnd);
    const now = Date.now();
    if (Number.isNaN(periodEnd.getTime()) || periodEnd.getTime() <= now) {
      throw new BadRequestException("End date must be in the future");
    }
    if (periodEnd.getTime() > now + MAX_COMPLIMENTARY_DAYS * 86_400_000) {
      throw new BadRequestException(`End date can be at most ${MAX_COMPLIMENTARY_DAYS} days away`);
    }
    const reason = input.reason.trim();

    const existing = await this.prisma.subscription.findFirst({
      where: { organizationId: orgId },
      orderBy: { createdAt: "desc" },
    });
    for (const razorpaySubId of [existing?.razorpaySubId, existing?.pendingRazorpaySubId]) {
      if (!razorpaySubId) continue;
      try {
        await this.saas.cancelGatewaySubscription({ razorpaySubId });
      } catch {
        // Gateway may already consider it cancelled; the local record is cleared either way.
      }
    }
    const planFeatures = await this.prisma.planFeature.findMany({ where: { planId: plan.id } });
    const entitlements = planFeatures.map((f) => ({
      module: f.module,
      enabled: f.enabled,
      limits: f.limits ?? undefined,
    }));
    const data = {
      planId: plan.id,
      status: "active" as const,
      isComplimentary: true,
      compTicketId: ticket.id,
      currentPeriodStart: new Date(now),
      currentPeriodEnd: periodEnd,
      trialEndsAt: null,
      graceUntil: null,
      cancelledAt: null,
      razorpaySubId: null,
      razorpayShortUrl: null,
      pendingPlanId: null,
      pendingRazorpaySubId: null,
    };

    const subscription = await this.prisma.$transaction(async (tx) => {
      let sub;
      if (existing) {
        await tx.subscriptionEntitlement.deleteMany({ where: { subscriptionId: existing.id } });
        sub = await tx.subscription.update({
          where: { id: existing.id },
          data: { ...data, entitlements: { create: entitlements } },
          include: { plan: true, entitlements: true },
        });
      } else {
        sub = await tx.subscription.create({
          data: { organizationId: orgId, ...data, entitlements: { create: entitlements } },
          include: { plan: true, entitlements: true },
        });
      }
      await tx.organization.update({ where: { id: orgId }, data: { status: "active" } });
      await tx.auditLog.create({
        data: {
          organizationId: orgId,
          userId: actorUserId ?? null,
          action: "subscription.complimentary_activated",
          entityType: "subscription",
          entityId: sub.id,
          metadata: {
            planId: plan.id,
            planSlug: plan.slug,
            periodEnd: periodEnd.toISOString(),
            ticketId: ticket.id,
            reason,
            previousStatus: existing?.status ?? null,
            previousPlanId: existing?.planId ?? null,
            previousOrgStatus: org.status,
          },
        },
      });
      await tx.supportTicketComment.create({
        data: {
          ticketId: ticket.id,
          authorId: actorUserId ?? null,
          body: `Subscription activated without payment: ${plan.name} until ${periodEnd.toISOString().slice(0, 10)}.\n${reason}`,
          isInternal: true,
        },
      });
      return sub;
    });
    return subscription;
  }

  async deleteOrganization(id: string, actorUserId?: string) {
    const org = await this.prisma.organization.findFirst({ where: { id, deletedAt: null } });
    if (!org) throw new NotFoundException("Organization not found");

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.organization.update({
        where: { id },
        data: { status: "cancelled", deletedAt: now },
      }),
      this.prisma.user.updateMany({
        where: { organizationId: id, deletedAt: null },
        data: { status: "inactive", deletedAt: now },
      }),
      this.prisma.auditLog.create({
        data: {
          organizationId: id,
          userId: actorUserId ?? null,
          action: "delete",
          entityType: "organization",
          entityId: id,
          metadata: { name: org.name, softDelete: true },
        },
      }),
    ]);
    return { deleted: true, id, name: org.name };
  }

  async manageSubscription(
    orgId: string,
    payload: {
      planId?: string;
      planSlug?: string;
      status: string;
      trialEndsAt?: string | null;
      currentPeriodEnd?: string | null;
      graceUntil?: string | null;
    },
  ) {
    // undefined = leave as is, null/"" = clear, otherwise must parse as a date.
    const parseDate = (v: string | null | undefined, field: string) => {
      if (v === undefined) return undefined;
      if (v === null || v === "") return null;
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) throw new BadRequestException(`Invalid ${field}`);
      return d;
    };
    // Only fields the caller sent: an untouched date must not appear in the update at all.
    const dates: Partial<Record<"trialEndsAt" | "currentPeriodEnd" | "graceUntil", Date | null>> = {};
    for (const field of ["trialEndsAt", "currentPeriodEnd", "graceUntil"] as const) {
      const value = parseDate(payload[field], field);
      if (value !== undefined) dates[field] = value;
    }

    const plan = payload.planId
      ? await this.prisma.plan.findUnique({ where: { id: payload.planId } })
      : payload.planSlug
        ? await this.prisma.plan.findUnique({ where: { slug: payload.planSlug } })
        : null;
    if (!plan) {
      throw new NotFoundException("Plan not found");
    }

    const subscription = await this.prisma.subscription.findFirst({
      where: { organizationId: orgId },
      orderBy: { createdAt: "desc" },
    });

    const planFeatures = await this.prisma.planFeature.findMany({
      where: { planId: plan.id },
    });

    if (subscription) {
      await this.prisma.subscriptionEntitlement.deleteMany({
        where: { subscriptionId: subscription.id },
      });

      const requestedStatus = payload.status.toLowerCase();
      const previousPlanId = subscription.planId;
      // A plan change on a trial must not end the trial or move its dates.
      const nextStatus =
        previousPlanId !== plan.id && subscription.status === "trial" ? "trial" : requestedStatus;
      if (nextStatus === "cancelled") {
        await this.saas.cancelGatewaySubscription(subscription);
      }

      const updated = await this.prisma.subscription.update({
        where: { id: subscription.id },
        data: {
          planId: plan.id,
          status: nextStatus as never,
          cancelledAt: nextStatus === "cancelled" ? new Date() : null,
          ...dates,
          entitlements: {
            create: planFeatures.map((f) => ({
              module: f.module,
              enabled: f.enabled,
              limits: f.limits ?? undefined,
              overridden: false,
            })),
          },
        },
        include: { plan: true, entitlements: true },
      });

      if (nextStatus !== "cancelled" && previousPlanId !== plan.id && subscription.razorpaySubId) {
        await this.saas.updateGatewayPlan(subscription.razorpaySubId, plan, subscription.billingCycle);
      }

      return updated;
    }

    return this.prisma.subscription.create({
      data: {
        organizationId: orgId,
        planId: plan.id,
        status: payload.status.toLowerCase() as never,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        ...(dates.trialEndsAt !== undefined ? { trialEndsAt: dates.trialEndsAt } : {}),
        ...(dates.currentPeriodEnd ? { currentPeriodEnd: dates.currentPeriodEnd } : {}),
        ...(dates.graceUntil !== undefined ? { graceUntil: dates.graceUntil } : {}),
        entitlements: {
          create: planFeatures.map((f) => ({
            module: f.module,
            enabled: f.enabled,
          })),
        },
      },
      include: { plan: true, entitlements: true },
    });
  }

  async onboardRestaurant(
    input: {
      companyName: string;
      planSlug: string;
      ownerEmail: string;
      ownerName?: string;
      ownerPhone: string;
      city?: string;
      address?: string;
      gstin?: string;
      outletName?: string;
      businessType?: string;
      restaurantSize?: string | null;
      trialEndsAt?: string;
    },
    revealTemporaryPassword = false,
    actorUserId?: string,
  ) {
    const ownerEmail = input.ownerEmail.trim().toLowerCase();
    const ownerPhone = input.ownerPhone?.trim() ?? "";
    const phoneError = invalidCustomerPhone(ownerPhone);
    if (phoneError) throw new BadRequestException(phoneError);
    const gstin = input.gstin?.trim().toUpperCase() || undefined;
    const gstinError = invalidGstin(gstin ?? "");
    if (gstinError) throw new BadRequestException(gstinError);
    const trialEndsAt = input.trialEndsAt ? assertTrialEnd(input.trialEndsAt) : undefined;
    const existingUser = await this.prisma.user.findFirst({
      where: { email: ownerEmail, deletedAt: null },
    });
    if (existingUser?.isSuperAdmin) {
      throw new BadRequestException(
        "Owner email cannot be your platform admin login. Use a unique email for the restaurant owner.",
      );
    }
    if (existingUser) {
      throw new BadRequestException(
        `Email "${ownerEmail}" is already registered. Use a unique owner email for this restaurant.`,
      );
    }

    const temporaryPassword = generateTemporaryPassword();
    const ownerName = input.ownerName?.trim() || "Owner";
    const result = await this.provisioning.provisionTenant({
      companyName: input.companyName,
      planSlug: input.planSlug,
      adminEmail: ownerEmail,
      adminPassword: temporaryPassword,
      adminName: ownerName,
      adminPhone: ownerPhone || undefined,
      city: input.city?.trim() || undefined,
      address: input.address?.trim() || undefined,
      gstin,
      outletName: input.outletName,
      status: "trial",
      mustChangePassword: true,
      actorUserId,
      businessType: input.businessType,
      restaurantSize:
        input.businessType === "restaurant" ? (input.restaurantSize ?? null) : null,
      trialDays: DEFAULT_TRIAL_DAYS,
      trialEndsAt,
    });

    const emailSent = await this.mail.sendOwnerCredentials({
      to: ownerEmail,
      ownerName,
      restaurantName: input.companyName,
      temporaryPassword,
      adminUrl: result.adminUrl,
    });

    let smsSent = false;
    const phone = input.ownerPhone?.trim();
    if (phone) {
      try {
        const sms = await this.msg91.sendTransactionalSms(
          phone,
          smsOwnerCredentials({
            companyName: input.companyName,
            email: ownerEmail,
            temporaryPassword,
            adminUrl: result.adminUrl,
          }),
        );
        smsSent = sms.sent;
      } catch {
        smsSent = false;
      }
    }

    return {
      ...result,
      emailSent,
      smsSent,
      ...temporaryPasswordPayload(revealTemporaryPassword, temporaryPassword),
    };
  }

  collectSubscription(orgId: string) {
    return this.saas.collectPayment(orgId);
  }

  syncPlansToRazorpay() {
    return this.saas.syncPlansToRazorpay();
  }

  async listPlans(visibility?: "public" | "private") {
    const plans = await this.prisma.plan.findMany({
      where: visibility ? { visibility } : undefined,
      orderBy: [{ sortOrder: "asc" }, { priceMonthly: "asc" }],
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        priceMonthly: true,
        priceYearly: true,
        maxOutlets: true,
        maxTerminals: true,
        maxUsers: true,
        visibility: true,
        isActive: true,
        sortOrder: true,
        razorpayPlanIdMonthly: true,
        razorpayPlanIdYearly: true,
        features: {
          select: { module: true, enabled: true },
          orderBy: { module: "asc" },
        },
        _count: { select: { subscriptions: true } },
      },
    });

    return plans.map((plan) => ({
      ...plan,
      priceMonthly: Number(plan.priceMonthly),
      priceYearly: Number(plan.priceYearly),
      subscriptionCount: plan._count.subscriptions,
      modules: plan.features.filter((f) => f.enabled).map((f) => f.module),
    }));
  }

  async createPlan(input: {
    name: string;
    slug: string;
    description?: string;
    priceMonthly?: number;
    priceYearly?: number;
    maxOutlets?: number;
    maxTerminals?: number;
    maxUsers?: number;
    visibility?: "public" | "private";
    modules?: string[];
  }) {
    const slug = input.slug.trim().toLowerCase().replace(/\s+/g, "-");
    const existing = await this.prisma.plan.findUnique({ where: { slug } });
    if (existing) throw new BadRequestException(`Plan slug "${slug}" already exists`);

    const modules = [...new Set((input.modules ?? []).map((m) => m.trim()).filter(Boolean))];
    const visibility = input.visibility === "private" ? "private" : "public";
    const plan = await this.prisma.plan.create({
      data: {
        name: input.name.trim(),
        slug,
        description: input.description?.trim() || null,
        priceMonthly: input.priceMonthly ?? 0,
        priceYearly: input.priceYearly ?? 0,
        maxOutlets: input.maxOutlets ?? 1,
        maxTerminals: input.maxTerminals ?? 2,
        maxUsers: input.maxUsers ?? 5,
        visibility,
        isActive: true,
        features:
          modules.length > 0
            ? { create: modules.map((module) => ({ module, enabled: true })) }
            : undefined,
      },
    });

    const plans = await this.listPlans();
    return plans.find((p) => p.id === plan.id);
  }

  async updatePlan(
    planId: string,
    input: {
      name?: string;
      description?: string | null;
      priceMonthly?: number;
      priceYearly?: number;
      maxOutlets?: number;
      maxTerminals?: number;
      maxUsers?: number;
      visibility?: "public" | "private";
      isActive?: boolean;
      sortOrder?: number;
    },
  ) {
    const plan = await this.prisma.plan.findUnique({ where: { id: planId } });
    if (!plan) throw new NotFoundException("Plan not found");

    const priceMonthlyChanged =
      input.priceMonthly !== undefined &&
      Number(input.priceMonthly) !== Number(plan.priceMonthly);
    const priceYearlyChanged =
      input.priceYearly !== undefined &&
      Number(input.priceYearly) !== Number(plan.priceYearly);

    await this.prisma.plan.update({
      where: { id: planId },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.priceMonthly !== undefined ? { priceMonthly: input.priceMonthly } : {}),
        ...(input.priceYearly !== undefined ? { priceYearly: input.priceYearly } : {}),
        ...(input.maxOutlets !== undefined ? { maxOutlets: input.maxOutlets } : {}),
        ...(input.maxTerminals !== undefined ? { maxTerminals: input.maxTerminals } : {}),
        ...(input.maxUsers !== undefined ? { maxUsers: input.maxUsers } : {}),
        ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(priceMonthlyChanged ? { razorpayPlanIdMonthly: null } : {}),
        ...(priceYearlyChanged ? { razorpayPlanIdYearly: null } : {}),
      },
    });

    const plans = await this.listPlans();
    return plans.find((p) => p.id === planId);
  }

  async deactivatePlan(planId: string) {
    const plan = await this.prisma.plan.findUnique({
      where: { id: planId },
      include: { _count: { select: { subscriptions: true } } },
    });
    if (!plan) throw new NotFoundException("Plan not found");
    if (plan._count.subscriptions > 0) {
      await this.prisma.plan.update({ where: { id: planId }, data: { isActive: false } });
      return { deactivated: true, deleted: false, id: planId };
    }
    await this.prisma.plan.delete({ where: { id: planId } });
    return { deactivated: false, deleted: true, id: planId };
  }

  async updatePlanModules(planId: string, modules: string[]) {
    const plan = await this.prisma.plan.findUnique({ where: { id: planId } });
    if (!plan) throw new NotFoundException("Plan not found");

    const uniqueModules = [...new Set(modules.map((m) => m.trim()).filter(Boolean))];

    await this.prisma.$transaction(async (tx) => {
      await tx.planFeature.updateMany({
        where: { planId },
        data: { enabled: false },
      });
      for (const module of uniqueModules) {
        await tx.planFeature.upsert({
          where: { planId_module: { planId, module } },
          update: { enabled: true },
          create: { planId, module, enabled: true },
        });
      }
    });

    const plans = await this.listPlans();
    return plans.find((p) => p.id === planId);
  }

  async analyticsOverview(range: "7d" | "30d" | "90d" = "30d") {
    const days = range === "7d" ? 7 : range === "90d" ? 90 : 30;
    const now = new Date();
    const rangeStart = startOfUtcDay(new Date(now.getTime() - (days - 1) * 24 * 60 * 60 * 1000));
    const todayStart = startOfUtcDay(now);
    const trialWindowEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const dayKeys = buildDaySeries(days, rangeStart);

    const [
      organizations,
      newOrgs,
      cancelledSubs,
      ordersInRange,
      ordersToday,
      pendingSyncEvents,
      failedSyncEvents,
      unreadNotifications,
      trialsEnding,
    ] = await Promise.all([
      this.prisma.organization.findMany({
        where: { deletedAt: null, slug: { not: PLATFORM_ORG_SLUG } },
        include: {
          subscriptions: {
            include: { plan: true },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      }),
      this.prisma.organization.findMany({
        where: { createdAt: { gte: rangeStart } },
        select: { createdAt: true },
      }),
      this.prisma.subscription.findMany({
        where: {
          status: "cancelled",
          cancelledAt: { gte: rangeStart },
        },
        select: { cancelledAt: true },
      }),
      this.prisma.order.findMany({
        where: { createdAt: { gte: rangeStart } },
        select: { createdAt: true },
      }),
      this.prisma.order.count({ where: { createdAt: { gte: todayStart } } }),
      this.prisma.syncEvent.count({ where: { status: "pending" } }),
      this.prisma.syncEvent.count({ where: { status: "failed" } }),
      this.prisma.notification.count({ where: { read: false } }),
      this.prisma.subscription.findMany({
        where: {
          status: "trial",
          trialEndsAt: { gte: now, lte: trialWindowEnd },
        },
        include: {
          organization: { select: { id: true, name: true, slug: true } },
          plan: { select: { slug: true, name: true } },
        },
        orderBy: { trialEndsAt: "asc" },
        take: 20,
      }),
    ]);

    let mrr = 0;
    let trialCount = 0;
    let activeOrgs = 0;
    const totalOrgs = organizations.length;
    const planMixMap = new Map<
      string,
      { planSlug: string; planName: string; count: number; mrr: number }
    >();

    for (const org of organizations) {
      if (org.status === "active" || org.status === "trial") activeOrgs += 1;
      const sub = org.subscriptions[0];
      if (!sub?.plan) continue;
      if (sub.status === "trial") trialCount += 1;
      const price =
        sub.billingCycle === "yearly" ? Number(sub.plan.priceYearly) / 12 : Number(sub.plan.priceMonthly);
      const paying = PAYING_SUB_STATUSES.includes(sub.status) && org.status !== "suspended";
      if (paying) mrr += price;
      const key = sub.plan.slug;
      const entry = planMixMap.get(key) ?? {
        planSlug: sub.plan.slug,
        planName: sub.plan.name,
        count: 0,
        mrr: 0,
      };
      entry.count += 1;
      if (paying) entry.mrr += price;
      planMixMap.set(key, entry);
    }

    const newOrgsByDay = Object.fromEntries(dayKeys.map((k) => [k, 0]));
    for (const o of newOrgs) {
      const k = dateKey(o.createdAt);
      if (k in newOrgsByDay) newOrgsByDay[k]! += 1;
    }

    const ordersByDay = Object.fromEntries(dayKeys.map((k) => [k, 0]));
    for (const o of ordersInRange) {
      const k = dateKey(o.createdAt);
      if (k in ordersByDay) ordersByDay[k]! += 1;
    }

    const cancelledInRange = cancelledSubs.length;

    return {
      range,
      rangeStart: rangeStart.toISOString(),
      generatedAt: now.toISOString(),
      saas: {
        mrr: Math.round(mrr * 100) / 100,
        arr: Math.round(mrr * 12 * 100) / 100,
        trialCount,
        cancelledInRange,
        planMix: [...planMixMap.values()].sort((a, b) => b.count - a.count),
        newOrganizationsByDay: dayKeys.map((date) => ({
          date,
          count: newOrgsByDay[date] ?? 0,
        })),
        trialsEndingSoon: trialsEnding.map((t) => ({
          organizationId: t.organization.id,
          organizationName: t.organization.name,
          organizationSlug: t.organization.slug,
          planSlug: t.plan.slug,
          planName: t.plan.name,
          trialEndsAt: t.trialEndsAt?.toISOString() ?? null,
        })),
      },
      ops: {
        totalOrganizations: totalOrgs,
        activeOrganizations: activeOrgs,
        ordersToday,
        pendingSyncEvents,
        failedSyncEvents,
        unreadNotifications,
        failedNotifications: failedSyncEvents,
        ordersByDay: dayKeys.map((date) => ({ date, count: ordersByDay[date] ?? 0 })),
      },
      alerts: [
        ...(failedSyncEvents > 0
          ? [{ severity: "error" as const, message: `${failedSyncEvents} failed sync events` }]
          : []),
        ...(pendingSyncEvents > 50
          ? [
              {
                severity: "warning" as const,
                message: `${pendingSyncEvents} pending sync events`,
              },
            ]
          : []),
        ...(trialsEnding.length > 0
          ? [
              {
                severity: "info" as const,
                message: `${trialsEnding.length} ${trialsEnding.length === 1 ? "trial ends" : "trials end"} within 7 days`,
              },
            ]
          : []),
      ],
    };
  }

  async health() {
    const [
      totalOrganizations,
      activeOrganizations,
      trialOrganizations,
      ordersToday,
      pendingSyncEvents,
      failedSyncEvents,
      unreadNotifications,
    ] = await Promise.all([
      this.prisma.organization.count({ where: TENANT_ORG_WHERE }),
      this.prisma.organization.count({
        where: { ...TENANT_ORG_WHERE, status: { in: ["active", "trial"] } },
      }),
      // Same definition as the dashboard: the latest subscription is a trial.
      this.prisma.organization
        .findMany({
          where: TENANT_ORG_WHERE,
          select: { subscriptions: { select: { status: true }, orderBy: { createdAt: "desc" }, take: 1 } },
        })
        .then((orgs) => orgs.filter((o) => o.subscriptions[0]?.status === "trial").length),
      this.prisma.order.count({
        where: {
          createdAt: {
            gte: startOfUtcDay(new Date()),
          },
        },
      }),
      this.prisma.syncEvent.count({ where: { status: "pending" } }),
      this.prisma.syncEvent.count({ where: { status: "failed" } }),
      this.prisma.notification.count({ where: { read: false } }),
    ]);

    return {
      status: "ok",
      timestamp: new Date().toISOString(),
      database: "connected",
      metrics: {
        totalOrganizations,
        activeOrganizations,
        trialOrganizations,
        ordersToday,
        pendingSyncEvents,
        failedNotifications: failedSyncEvents,
        failedSyncEvents,
        unreadNotifications,
      },
    };
  }

  async updateOrganizationEnvironment(
    id: string,
    body: {
      environmentClass: number;
      sandboxSkipEmailOtp?: boolean;
      sandboxSkipSmsOtp?: boolean;
      sandboxRelaxPassword?: boolean;
    },
    actorUserId?: string,
  ) {
    const org = await this.prisma.organization.findUnique({ where: { id } });
    if (!org) throw new NotFoundException("Organization not found");

    const environmentClass = Number(body.environmentClass);
    if (
      environmentClass !== TENANT_ENV_SANDBOX &&
      environmentClass !== TENANT_ENV_LIVE
    ) {
      throw new BadRequestException("environmentClass must be 0 (Sandbox) or 1 (Live)");
    }

    const data: Prisma.OrganizationUpdateInput = {
      environmentClass,
    };

    if (environmentClass === TENANT_ENV_SANDBOX) {
      if (body.sandboxSkipEmailOtp !== undefined) {
        data.sandboxSkipEmailOtp = body.sandboxSkipEmailOtp;
      }
      if (body.sandboxSkipSmsOtp !== undefined) {
        data.sandboxSkipSmsOtp = body.sandboxSkipSmsOtp;
      }
      if (body.sandboxRelaxPassword !== undefined) {
        data.sandboxRelaxPassword = body.sandboxRelaxPassword;
      }
    }

    const updated = await this.prisma.organization.update({
      where: { id },
      data,
    });
    // Sandbox flags can switch off login OTP, so every change is audited.
    await this.prisma.auditLog.create({
      data: {
        organizationId: id,
        userId: actorUserId ?? null,
        action: "tenant.environment_changed",
        entityType: "organization",
        entityId: id,
        metadata: {
          from: {
            environmentClass: org.environmentClass,
            sandboxSkipEmailOtp: org.sandboxSkipEmailOtp,
            sandboxSkipSmsOtp: org.sandboxSkipSmsOtp,
            sandboxRelaxPassword: org.sandboxRelaxPassword,
          },
          to: {
            environmentClass: updated.environmentClass,
            sandboxSkipEmailOtp: updated.sandboxSkipEmailOtp,
            sandboxSkipSmsOtp: updated.sandboxSkipSmsOtp,
            sandboxRelaxPassword: updated.sandboxRelaxPassword,
          },
        },
      },
    });

    return {
      id: updated.id,
      name: updated.name,
      slug: updated.slug,
      status: updated.status,
      environmentClass: updated.environmentClass,
      sandboxSkipEmailOtp: updated.sandboxSkipEmailOtp,
      sandboxSkipSmsOtp: updated.sandboxSkipSmsOtp,
      sandboxRelaxPassword: updated.sandboxRelaxPassword,
    };
  }

  /**
   * Labs SQL connection. Set LABS_DATABASE_URL to a read-only Postgres role in production;
   * falls back to the app connection (still wrapped in a READ ONLY transaction).
   */
  private labsDb(): PrismaClient {
    const url = process.env.LABS_DATABASE_URL?.trim();
    if (!url) return this.prisma;
    if (!this.labsClient) {
      this.labsClient = new PrismaClient({ datasources: { db: { url } } });
    }
    return this.labsClient;
  }

  startLabsStepUp(userId: string, email: string) {
    return this.auth.startStepUp(userId, email);
  }

  verifyLabsStepUp(userId: string, challengeToken: string, otp: string) {
    return this.auth.verifyStepUp(userId, challengeToken, otp);
  }

  assertLabsStepUp(userId: string, token: string | undefined) {
    this.auth.assertStepUp(userId, token);
  }

  async runLabsSql(sqlRaw: string, actorEmail: string) {
    const preview = sqlRaw.trim().slice(0, LABS_SQL_PREVIEW_CHARS);
    const started = Date.now();
    let sql: string;
    try {
      sql = assertSelectOnlySql(sqlRaw);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.prisma.superAdminSqlAudit.create({
        data: {
          actorEmail: actorEmail || "unknown",
          sqlPreview: preview,
          success: false,
          error: message,
          durationMs: Date.now() - started,
        },
      });
      throw err;
    }

    const limitedSql = `SELECT * FROM (${sql}) AS labs_q LIMIT ${LABS_SQL_MAX_ROWS + 1}`;

    try {
      const rows = await this.labsDb().$transaction(
        async (tx) => {
          // Must be the first statement: Postgres rejects any write for the rest of the tx.
          await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
          await tx.$executeRawUnsafe(
            `SET LOCAL statement_timeout = '${LABS_SQL_TIMEOUT_MS}'`,
          );
          return tx.$queryRawUnsafe<Record<string, unknown>[]>(limitedSql);
        },
        { timeout: LABS_SQL_TIMEOUT_MS + 2_000 },
      );

      const truncated = rows.length > LABS_SQL_MAX_ROWS;
      const limited = truncated ? rows.slice(0, LABS_SQL_MAX_ROWS) : rows;
      const durationMs = Date.now() - started;
      const columns =
        limited.length > 0
          ? Object.keys(limited[0]!)
          : [];

      const serialized = limited.map((row) => {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(row)) {
          if (typeof v === "bigint") out[k] = v.toString();
          else if (v instanceof Date) out[k] = v.toISOString();
          else if (v != null && typeof v === "object") out[k] = v;
          else out[k] = v;
        }
        return out;
      });

      await this.prisma.superAdminSqlAudit.create({
        data: {
          actorEmail: actorEmail || "unknown",
          sqlPreview: preview,
          rowCount: serialized.length,
          durationMs,
          success: true,
        },
      });

      return {
        columns,
        rows: serialized,
        truncated,
        durationMs,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.prisma.superAdminSqlAudit.create({
        data: {
          actorEmail: actorEmail || "unknown",
          sqlPreview: preview,
          success: false,
          error: message.slice(0, 2000),
          durationMs: Date.now() - started,
        },
      });
      throw new BadRequestException(message);
    }
  }

  async listLabsSqlAudits(limit = 50) {
    const take = Math.min(Math.max(limit, 1), 100);
    const audits = await this.prisma.superAdminSqlAudit.findMany({
      orderBy: { createdAt: "desc" },
      take,
    });
    return audits.map((a) => ({
      id: a.id,
      actorEmail: a.actorEmail,
      sqlPreview: a.sqlPreview,
      rowCount: a.rowCount,
      durationMs: a.durationMs,
      success: a.success,
      error: a.error,
      createdAt: a.createdAt.toISOString(),
    }));
  }
}
