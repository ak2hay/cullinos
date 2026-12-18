import { isEdge } from "../edge-sync/edge-config";
import { BadRequestException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MailService } from "../mail/mail.service";
import { AuditService } from "../audit/audit.service";
import { CustomerPrivacyService } from "../privacy/customer-privacy.service";
import { Msg91Service } from "../sms/msg91.service";
import { WalletService, smsSegments } from "../wallet/wallet.service";
import { resolveApiPublicOrigin } from "../../common/public-asset-url.util";

const SEND_DELAY_MS = 50;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function marketingSiteUrl(): string {
  return (
    process.env.MARKETING_SITE_URL?.replace(/\/$/, "") ||
    process.env.WEB_APP_URL?.replace(/\/$/, "") ||
    "https://cullinos.com"
  );
}

@Injectable()
export class PromoService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PromoService.name);
  private dueTimer?: ReturnType<typeof setInterval>;

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private audit: AuditService,
    private customerPrivacy: CustomerPrivacyService,
    private sms: Msg91Service,
    private wallet: WalletService,
  ) {}

  onModuleInit() {
    if (isEdge()) return; // campaigns are sent from the cloud only, or customers get them twice
    this.dueTimer = setInterval(() => {
      void this.dispatchDue().catch((err: Error) =>
        this.logger.error(`Scheduled campaign dispatch failed: ${err.message}`),
      );
    }, 60_000);
  }

  onModuleDestroy() {
    if (this.dueTimer) clearInterval(this.dueTimer);
  }

  listCustomerRecipients(organizationId: string) {
    return this.prisma.customer.findMany({
      where: {
        organizationId,
        anonymizedAt: null,
        marketingEmailOptIn: true,
        email: { not: null },
        NOT: { email: "" },
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        marketingEmailOptIn: true,
      },
      take: 500,
      orderBy: { name: "asc" },
    });
  }

  async listOwnerRecipients() {
    const owners = await this.prisma.user.findMany({
      where: {
        status: "active",
        isSuperAdmin: false,
        userRoles: { some: { role: { slug: "owner" } } },
      },
      select: {
        id: true,
        email: true,
        name: true,
        organization: { select: { id: true, name: true } },
      },
      take: 1000,
      orderBy: { email: "asc" },
    });

    if (owners.length > 0) {
      return owners.map((o) => ({
        id: o.id,
        email: o.email,
        name: o.name,
        organizationId: o.organization.id,
        organizationName: o.organization.name,
      }));
    }

    const orgs = await this.prisma.organization.findMany({
      where: {
        email: { not: null },
        NOT: { email: "" },
        status: { in: ["active", "trial"] },
      },
      select: { id: true, name: true, email: true },
      take: 1000,
    });

    return orgs
      .filter((o): o is typeof o & { email: string } => !!o.email)
      .map((o) => ({
        id: `org:${o.id}`,
        email: o.email,
        name: o.name,
        organizationId: o.id,
        organizationName: o.name,
      }));
  }

  async sendCustomerCampaign(
    organizationId: string,
    createdByUserId: string,
    subject: string,
    body: string,
    customerIds?: string[],
  ) {
    const recipients = await this.prisma.customer.findMany({
      where: {
        organizationId,
        anonymizedAt: null,
        marketingEmailOptIn: true,
        email: { not: null },
        NOT: { email: "" },
        ...(customerIds?.length ? { id: { in: customerIds } } : {}),
      },
      select: { id: true, email: true, unsubscribeToken: true },
      take: 500,
    });

    const withEmail = recipients.filter(
      (r): r is { id: string; email: string; unsubscribeToken: string | null } =>
        !!r.email,
    );

    const campaign = await this.prisma.emailCampaign.create({
      data: {
        scope: "org_customers",
        organizationId,
        createdByUserId,
        subject,
        body,
        recipientCount: withEmail.length,
        status: "sending",
      },
    });

    let sentCount = 0;
    let failedCount = 0;
    const base = marketingSiteUrl();
    const apiOrigin = resolveApiPublicOrigin();

    for (const recipient of withEmail) {
      const token =
        recipient.unsubscribeToken ??
        (await this.customerPrivacy.ensureUnsubscribeToken(recipient.id));
      const unsubscribeUrl = `${base}/unsubscribe?token=${encodeURIComponent(token)}`;
      const oneClickUrl = apiOrigin
        ? `${apiOrigin}/api/v1/public/privacy/unsubscribe?token=${encodeURIComponent(token)}`
        : undefined;
      const ok = await this.mail.sendPromoEmail(
        recipient.email,
        subject,
        body,
        { unsubscribeUrl, oneClickUrl },
      );
      if (ok) sentCount += 1;
      else failedCount += 1;
      await sleep(SEND_DELAY_MS);
    }

    const status =
      sentCount === 0 && withEmail.length > 0
        ? "failed"
        : failedCount === withEmail.length && withEmail.length > 0
          ? "failed"
          : "sent";

    await this.audit.log({
      organizationId,
      userId: createdByUserId,
      action: "promo_campaign_sent",
      entityType: "EmailCampaign",
      entityId: campaign.id,
      metadata: {
        recipientCount: withEmail.length,
        sentCount,
        failedCount,
        consentFiltered: true,
      },
    });

    return this.prisma.emailCampaign.update({
      where: { id: campaign.id },
      data: { sentCount, failedCount, status },
    });
  }

  async sendOwnerCampaign(
    createdByUserId: string,
    subject: string,
    body: string,
    ownerUserIds?: string[],
  ) {
    if (!ownerUserIds?.length) {
      throw new BadRequestException("Select at least one recipient");
    }
    const recipients = await this.listOwnerRecipients();
    const filtered = recipients.filter((r) => ownerUserIds.includes(r.id));
    if (!filtered.length) throw new BadRequestException("Select at least one recipient");

    const campaign = await this.prisma.emailCampaign.create({
      data: {
        scope: "platform_owners",
        createdByUserId,
        subject,
        body,
        recipientCount: filtered.length,
        audienceIds: ownerUserIds,
        status: "sending",
      },
    });
    return this.deliverOwnerCampaign(campaign.id, subject, body, filtered);
  }

  saveOwnerDraft(createdByUserId: string, subject: string, body: string, ownerUserIds: string[] = []) {
    return this.prisma.emailCampaign.create({
      data: {
        scope: "platform_owners",
        createdByUserId,
        subject,
        body,
        recipientCount: ownerUserIds.length,
        audienceIds: ownerUserIds,
        status: "draft",
      },
    });
  }

  scheduleOwnerCampaign(
    createdByUserId: string,
    subject: string,
    body: string,
    scheduledAt: string,
    ownerUserIds?: string[],
  ) {
    if (!ownerUserIds?.length) throw new BadRequestException("Select at least one recipient");
    const when = new Date(scheduledAt);
    if (Number.isNaN(when.getTime())) throw new BadRequestException("Invalid schedule time");
    return this.prisma.emailCampaign.create({
      data: {
        scope: "platform_owners",
        createdByUserId,
        subject,
        body,
        recipientCount: ownerUserIds.length,
        audienceIds: ownerUserIds,
        status: "scheduled",
        scheduledAt: when,
      },
    });
  }

  private async deliverOwnerCampaign(
    campaignId: string,
    subject: string,
    body: string,
    filtered: { email: string }[],
  ) {
    let sentCount = 0;
    let failedCount = 0;
    for (const recipient of filtered) {
      const ok = await this.mail.sendPromoEmail(recipient.email, subject, body);
      if (ok) sentCount += 1;
      else failedCount += 1;
      await sleep(SEND_DELAY_MS);
    }
    const status =
      sentCount === 0 && filtered.length > 0
        ? "failed"
        : failedCount === filtered.length && filtered.length > 0
          ? "failed"
          : "sent";
    return this.prisma.emailCampaign.update({
      where: { id: campaignId },
      data: { sentCount, failedCount, status, recipientCount: filtered.length },
    });
  }

  listSmsRecipients(organizationId: string) {
    return this.prisma.customer.findMany({
      where: {
        organizationId,
        anonymizedAt: null,
        marketingSmsOptIn: true,
        phone: { not: null },
        NOT: { phone: "" },
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        marketingSmsOptIn: true,
      },
      take: 500,
      orderBy: { name: "asc" },
    });
  }

  async sendSmsCampaign(
    organizationId: string,
    createdByUserId: string,
    body: string,
    customerIds?: string[],
    existingId?: string,
  ) {
    if (!customerIds?.length) throw new BadRequestException("Select at least one recipient");
    const recipients = await this.prisma.customer.findMany({
      where: {
        organizationId,
        anonymizedAt: null,
        marketingSmsOptIn: true,
        phone: { not: null },
        NOT: { phone: "" },
        ...(customerIds?.length ? { id: { in: customerIds } } : {}),
      },
      select: { id: true, phone: true },
      take: 500,
    });

    const phones = recipients
      .map((r) => r.phone)
      .filter((p): p is string => !!p);

    const segments = smsSegments(body);
    const reservedUnits = phones.length * segments;
    await this.wallet.assertCanAffordSms(organizationId, reservedUnits);

    const campaign = existingId
      ? await this.prisma.smsCampaign.update({
          where: { id: existingId },
          data: { status: "sending", recipientCount: phones.length, audienceIds: customerIds },
        })
      : await this.prisma.smsCampaign.create({
          data: {
            organizationId,
            createdByUserId,
            body,
            recipientCount: phones.length,
            audienceIds: customerIds,
            status: "sending",
          },
        });

    let reservation;
    try {
      reservation = await this.wallet.reserveCharge(organizationId, "sms", reservedUnits, {
        referenceType: "sms_campaign",
        referenceId: campaign.id,
        note: `SMS campaign: ${phones.length} recipients × ${segments} part(s)`,
      });
    } catch (err) {
      await this.prisma.smsCampaign.update({
        where: { id: campaign.id },
        data: { status: "failed", failedCount: phones.length },
      });
      throw err;
    }

    let sentCount = 0;
    let failedCount = phones.length;
    let chargedPaise = reservation?.amountPaise ?? 0;
    try {
      const result = await this.sms.sendCampaignSms(phones, body);
      sentCount = result.sent;
      failedCount = result.failed;
    } finally {
      // Return credits for undelivered messages even if sending threw midway.
      chargedPaise = await this.wallet
        .settleReservation(organizationId, reservation, reservedUnits, sentCount * segments)
        .catch((err) => {
          this.logger.error(
            `Wallet refund failed for SMS campaign ${campaign.id}: ${
              err instanceof Error ? err.message : err
            }`,
          );
          return chargedPaise;
        });
    }
    const status =
      sentCount === 0 && phones.length > 0
        ? "failed"
        : failedCount === phones.length && phones.length > 0
          ? "failed"
          : "sent";

    await this.audit.log({
      organizationId,
      userId: createdByUserId,
      action: "sms_campaign_sent",
      entityType: "SmsCampaign",
      entityId: campaign.id,
      metadata: {
        recipientCount: phones.length,
        sentCount,
        failedCount,
        chargedPaise,
        consentFiltered: true,
      },
    });

    return this.prisma.smsCampaign.update({
      where: { id: campaign.id },
      data: { sentCount, failedCount, status, chargedPaise },
    });
  }

  saveSmsDraft(organizationId: string, createdByUserId: string, body: string, customerIds: string[] = []) {
    return this.prisma.smsCampaign.create({
      data: {
        organizationId,
        createdByUserId,
        body,
        recipientCount: customerIds.length,
        audienceIds: customerIds,
        status: "draft",
      },
    });
  }

  scheduleSmsCampaign(
    organizationId: string,
    createdByUserId: string,
    body: string,
    scheduledAt: string,
    customerIds?: string[],
  ) {
    if (!customerIds?.length) throw new BadRequestException("Select at least one recipient");
    const when = new Date(scheduledAt);
    if (Number.isNaN(when.getTime())) throw new BadRequestException("Invalid schedule time");
    return this.prisma.smsCampaign.create({
      data: {
        organizationId,
        createdByUserId,
        body,
        recipientCount: customerIds.length,
        audienceIds: customerIds,
        status: "scheduled",
        scheduledAt: when,
      },
    });
  }

  private async dispatchDue() {
    const now = new Date();
    const emails = await this.prisma.emailCampaign.findMany({
      where: { status: "scheduled", scheduledAt: { lte: now }, scope: "platform_owners" },
      take: 10,
    });
    for (const row of emails) {
      const recipients = await this.listOwnerRecipients();
      const filtered = recipients.filter((r) => row.audienceIds.includes(r.id));
      await this.prisma.emailCampaign.update({ where: { id: row.id }, data: { status: "sending" } });
      await this.deliverOwnerCampaign(row.id, row.subject, row.body, filtered);
    }
    const smsRows = await this.prisma.smsCampaign.findMany({
      where: { status: "scheduled", scheduledAt: { lte: now } },
      take: 10,
    });
    for (const row of smsRows) {
      await this.sendSmsCampaign(row.organizationId, row.createdByUserId, row.body, row.audienceIds, row.id);
    }
  }

  listSmsCampaigns(organizationId: string) {
    return this.prisma.smsCampaign.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        body: true,
        recipientCount: true,
        sentCount: true,
        failedCount: true,
        chargedPaise: true,
        status: true,
        createdAt: true,
      },
    });
  }

  listOwnerCampaigns(page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    return this.prisma.emailCampaign.findMany({
      where: { scope: "platform_owners" },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      select: {
        id: true,
        subject: true,
        recipientCount: true,
        sentCount: true,
        failedCount: true,
        status: true,
        createdAt: true,
      },
    });
  }
}
