import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import {
  PUBLIC_PLAN_CATALOG,
  modulesForPublicPlanSlug,
  type PublicPlanSlug,
} from "@cullinos/shared";
import { PrismaService } from "../../prisma/prisma.service";
import { SaasBillingService } from "../subscriptions/saas-billing.service";

const PUBLIC_SLUGS = Object.keys(PUBLIC_PLAN_CATALOG) as PublicPlanSlug[];

@Injectable()
export class PlanBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(PlanBootstrapService.name);

  constructor(
    private prisma: PrismaService,
    private saas: SaasBillingService,
  ) {}

  async onModuleInit() {
    try {
      await this.seedMissingPlans();
      await this.syncSubscriptionEntitlements();
    } catch (err) {
      this.logger.error(
        "Plan bootstrap failed — run db:seed manually. API will continue starting.",
        err instanceof Error ? err.message : err,
      );
      return;
    }

    try {
      await this.saas.syncPlansToRazorpay();
    } catch (err) {
      this.logger.warn(
        "Razorpay plan sync failed after entitlement bootstrap — entitlements are still up to date.",
        err instanceof Error ? err.message : err,
      );
    }
  }

  /**
   * Create public catalog plans whose slug is missing. Existing plan rows are never
   * updated: prices, Razorpay plan ids, names and limits are managed in super-admin.
   * Catalog modules missing on a plan are added; existing plan_features are left as is.
   */
  private async seedMissingPlans() {
    let created = 0;
    for (const slug of PUBLIC_SLUGS) {
      const catalog = PUBLIC_PLAN_CATALOG[slug];
      let plan = await this.prisma.plan.findUnique({ where: { slug }, select: { id: true } });
      if (!plan) {
        plan = await this.prisma.plan.create({
          data: {
            name: catalog.name,
            slug,
            description: catalog.description,
            priceMonthly: catalog.priceMonthly,
            priceYearly: catalog.priceYearly,
            maxOutlets: catalog.maxOutlets,
            maxTerminals: catalog.maxTerminals,
            maxUsers: catalog.maxUsers,
            sortOrder: catalog.sortOrder,
            visibility: "public",
            isActive: true,
          },
          select: { id: true },
        });
        created++;
      }
      await this.prisma.planFeature.createMany({
        data: modulesForPublicPlanSlug(slug).map((module) => ({
          planId: plan.id,
          module,
          enabled: true,
        })),
        skipDuplicates: true,
      });
    }
    this.logger.log(`Plan bootstrap complete — created ${created} missing public plan(s)`);
  }

  /**
   * For every active/trial subscription, insert any missing SubscriptionEntitlement
   * rows that exist on the plan's features but not yet on the subscription, and
   * re-enable rows that were left disabled after plan modules were restored.
   */
  private async syncSubscriptionEntitlements() {
    const subscriptions = await this.prisma.subscription.findMany({
      where: { status: { in: ["active", "trial"] } },
      include: {
        plan: { include: { features: true } },
        entitlements: true,
      },
    });

    let synced = 0;
    for (const sub of subscriptions) {
      const byModule = new Map(sub.entitlements.map((e) => [e.module, e]));
      for (const feature of sub.plan.features) {
        if (!feature.enabled) continue;
        const existing = byModule.get(feature.module);
        if (!existing) {
          await this.prisma.subscriptionEntitlement.create({
            data: {
              subscriptionId: sub.id,
              module: feature.module,
              enabled: feature.enabled,
            },
          });
          synced++;
          continue;
        }
        if (feature.enabled && !existing.enabled && !existing.overridden) {
          await this.prisma.subscriptionEntitlement.update({
            where: { id: existing.id },
            data: { enabled: true },
          });
          synced++;
        }
      }
    }

    if (synced > 0) {
      this.logger.log(
        `Synced ${synced} subscription entitlement(s) across ${subscriptions.length} subscription(s)`,
      );
    }
  }
}
