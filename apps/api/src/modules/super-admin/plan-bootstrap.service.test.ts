import { describe, expect, it, vi } from "vitest";
import { PUBLIC_PLAN_CATALOG } from "@cullinos/shared";
import { PlanBootstrapService } from "./plan-bootstrap.service";

const SLUGS = Object.keys(PUBLIC_PLAN_CATALOG);

function setup(existingSlugs: string[], subscriptions: unknown[] = []) {
  const prisma = {
    plan: {
      findUnique: vi.fn(async ({ where }: { where: { slug: string } }) =>
        existingSlugs.includes(where.slug) ? { id: `plan_${where.slug}` } : null,
      ),
      create: vi.fn(async ({ data }: { data: { slug: string } }) => ({ id: `new_${data.slug}` })),
      update: vi.fn(),
      upsert: vi.fn(),
      updateMany: vi.fn(),
    },
    planFeature: {
      createMany: vi.fn(async () => ({ count: 0 })),
      updateMany: vi.fn(),
      upsert: vi.fn(),
    },
    subscription: { findMany: vi.fn(async () => subscriptions) },
    subscriptionEntitlement: { create: vi.fn(), update: vi.fn() },
  };
  const saas = { syncPlansToRazorpay: vi.fn(async () => undefined) };
  return { service: new PlanBootstrapService(prisma as never, saas as never), prisma };
}

describe("PlanBootstrapService", () => {
  it("never rewrites an existing plan row (prices, Razorpay id, name, limits)", async () => {
    const { service, prisma } = setup(SLUGS);
    await service.onModuleInit();
    expect(prisma.plan.create).not.toHaveBeenCalled();
    expect(prisma.plan.update).not.toHaveBeenCalled();
    expect(prisma.plan.upsert).not.toHaveBeenCalled();
    expect(prisma.plan.updateMany).not.toHaveBeenCalled();
  });

  it("adds missing catalog modules but never disables existing ones", async () => {
    const { service, prisma } = setup(["starter"]);
    await service.onModuleInit();
    expect(prisma.planFeature.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skipDuplicates: true,
        data: expect.arrayContaining([expect.objectContaining({ planId: "plan_starter", enabled: true })]),
      }),
    );
    expect(prisma.planFeature.updateMany).not.toHaveBeenCalled();
    expect(prisma.planFeature.upsert).not.toHaveBeenCalled();
  });

  it("creates a missing plan from the catalog with its prices", async () => {
    const { service, prisma } = setup(SLUGS.filter((s) => s !== "qsr"));
    await service.onModuleInit();
    expect(prisma.plan.create).toHaveBeenCalledTimes(1);
    expect(prisma.plan.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          slug: "qsr",
          priceMonthly: PUBLIC_PLAN_CATALOG.qsr.priceMonthly,
          priceYearly: PUBLIC_PLAN_CATALOG.qsr.priceYearly,
          visibility: "public",
        }),
      }),
    );
    expect(prisma.planFeature.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([expect.objectContaining({ planId: "new_qsr" })]),
      }),
    );
  });

  it("re-enables a plan module on a subscription unless an admin overrode it", async () => {
    const plan = { features: [{ module: "pos", enabled: true }, { module: "crm", enabled: true }] };
    const { service, prisma } = setup(SLUGS, [
      {
        id: "sub_1",
        plan,
        entitlements: [
          { id: "e1", module: "pos", enabled: false, overridden: false },
          { id: "e2", module: "crm", enabled: false, overridden: true },
        ],
      },
    ]);
    await service.onModuleInit();
    expect(prisma.subscriptionEntitlement.update).toHaveBeenCalledTimes(1);
    expect(prisma.subscriptionEntitlement.update).toHaveBeenCalledWith({
      where: { id: "e1" },
      data: { enabled: true },
    });
  });
});
