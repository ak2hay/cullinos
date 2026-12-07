import { describe, expect, it, vi } from "vitest";
import { SuperAdminService } from "./super-admin.service";

describe("manageSubscription plan change", () => {
  it("updates the existing Razorpay subscription and leaves the trial end alone", async () => {
    const trialEndsAt = new Date("2026-11-01T00:00:00.000Z");
    const plan = { id: "plan_new", slug: "growth" };
    let written: Record<string, unknown> | undefined;
    const updateGatewayPlan = vi.fn().mockResolvedValue(undefined);
    const recreateForPlanChange = vi.fn();
    const prisma = {
      plan: { findUnique: vi.fn().mockResolvedValue(plan) },
      planFeature: { findMany: vi.fn().mockResolvedValue([]) },
      subscriptionEntitlement: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
      subscription: {
        findFirst: vi.fn().mockResolvedValue({
          id: "sub_1",
          planId: "plan_old",
          status: "trial",
          razorpaySubId: "sub_rzp",
          billingCycle: "yearly",
          trialEndsAt,
        }),
        update: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
          written = data;
          return { id: "sub_1", ...data, trialEndsAt };
        }),
      },
    };
    const svc = Object.create(SuperAdminService.prototype) as SuperAdminService;
    Object.assign(svc, { prisma, saas: { updateGatewayPlan, recreateForPlanChange, cancelGatewaySubscription: vi.fn() } });

    await svc.manageSubscription("org_1", { planId: "plan_new", status: "active" });

    expect(updateGatewayPlan).toHaveBeenCalledWith("sub_rzp", plan, "yearly");
    expect(recreateForPlanChange).not.toHaveBeenCalled();
    expect(written?.status).toBe("trial");
    expect(written).not.toHaveProperty("trialEndsAt");
    expect(written).not.toHaveProperty("razorpaySubId");
  });
});
