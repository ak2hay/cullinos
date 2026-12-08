import { describe, expect, it, vi } from "vitest";
import { PAYMENT_GRACE_DAYS } from "@cullinos/shared";
import { SaasBillingService } from "./saas-billing.service";

function makePlan(overrides: Record<string, unknown> = {}) {
  return {
    id: "plan_1",
    slug: "starter",
    name: "Starter",
    description: "Starter plan",
    priceMonthly: 499,
    priceYearly: 0,
    razorpayPlanIdMonthly: "plan_stale",
    razorpayPlanIdYearly: null,
    ...overrides,
  };
}

function makeOrg(overrides: Record<string, unknown> = {}) {
  return {
    id: "org_1",
    name: "Happy house",
    email: "happy@example.com",
    phone: null,
    razorpayCustomerId: "cust_stale",
    ...overrides,
  };
}

function makeSubscription(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub_1",
    organizationId: "org_1",
    status: "trial",
    razorpaySubId: null,
    razorpayShortUrl: null,
    billingCycle: "monthly",
    pendingBillingCycle: null,
    plan: makePlan(),
    ...overrides,
  };
}

describe("SaasBillingService collectPayment stale ID recovery", () => {
  it("recreates missing Razorpay plan and customer then creates subscription", async () => {
    const plan = makePlan();
    const org = makeOrg();
    const subscription = makeSubscription({ plan });

    const prisma = {
      organization: {
        findUnique: vi.fn().mockResolvedValue(org),
        update: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          ...org,
          ...data,
        })),
      },
      subscription: {
        findFirst: vi.fn().mockResolvedValue(subscription),
        update: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          ...subscription,
          ...data,
          plan,
        })),
      },
      plan: {
        update: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          ...plan,
          ...data,
        })),
      },
    };

    const razorpay = {
      requireConfigured: vi.fn(),
      keyId: vi.fn().mockReturnValue("rzp_test_key"),
      fetchPlan: vi.fn().mockResolvedValue(null),
      fetchCustomer: vi.fn().mockResolvedValue(null),
      fetchSubscription: vi.fn(),
      createPlan: vi.fn().mockResolvedValue({ id: "plan_new" }),
      createCustomer: vi.fn().mockResolvedValue({ id: "cust_new" }),
      createSubscription: vi.fn().mockResolvedValue({
        id: "sub_rzp_new",
        short_url: "https://rzp.io/i/checkout",
      }),
    };

    const service = new SaasBillingService(prisma as never, razorpay as never);
    const result = await service.collectPayment("org_1");

    expect(razorpay.fetchPlan).toHaveBeenCalledWith("plan_stale");
    expect(razorpay.createPlan).toHaveBeenCalled();
    expect(razorpay.fetchCustomer).toHaveBeenCalledWith("cust_stale");
    expect(razorpay.createCustomer).toHaveBeenCalled();
    expect(razorpay.createSubscription).toHaveBeenCalledWith({
      planId: "plan_new",
      customerId: "cust_new",
      totalCount: 120,
      notes: {
        kind: "saas",
        organizationId: "org_1",
        subscriptionId: "sub_1",
        billingCycle: "monthly",
      },
    });
    // The stale monthly id is replaced only by the new one, never cleared first.
    expect(prisma.plan.update).toHaveBeenCalledTimes(1);
    expect(prisma.plan.update).toHaveBeenCalledWith({
      where: { id: "plan_1" },
      data: { razorpayPlanIdMonthly: "plan_new" },
    });
    expect(result).toMatchObject({
      organizationId: "org_1",
      subscriptionId: "sub_1",
      razorpaySubId: "sub_rzp_new",
      shortUrl: "https://rzp.io/i/checkout",
      status: "trial",
      keyId: "rzp_test_key",
    });
  });

  it("reuses payable gateway subscription short URL", async () => {
    const subscription = makeSubscription({
      status: "past_due",
      razorpaySubId: "sub_rzp_existing",
      razorpayShortUrl: "https://rzp.io/i/old",
    });

    const prisma = {
      organization: {
        findUnique: vi.fn().mockResolvedValue(makeOrg()),
      },
      subscription: {
        findFirst: vi.fn().mockResolvedValue(subscription),
        update: vi.fn(),
      },
      plan: { update: vi.fn() },
    };

    const razorpay = {
      requireConfigured: vi.fn(),
      keyId: vi.fn().mockReturnValue("rzp_test_key"),
      fetchSubscription: vi.fn().mockResolvedValue({
        id: "sub_rzp_existing",
        status: "created",
        short_url: "https://rzp.io/i/live",
      }),
      fetchPlan: vi.fn(),
      fetchCustomer: vi.fn(),
      createPlan: vi.fn(),
      createCustomer: vi.fn(),
      createSubscription: vi.fn(),
    };

    const service = new SaasBillingService(prisma as never, razorpay as never);
    const result = await service.collectPayment("org_1");

    expect(razorpay.createSubscription).not.toHaveBeenCalled();
    expect(result.shortUrl).toBe("https://rzp.io/i/live");
    expect(result.razorpaySubId).toBe("sub_rzp_existing");
  });

  it("clears non-payable subscription and creates a new checkout", async () => {
    const plan = makePlan({ razorpayPlanIdMonthly: "plan_ok" });
    const org = makeOrg({ razorpayCustomerId: "cust_ok" });
    const subscription = makeSubscription({
      status: "past_due",
      razorpaySubId: "sub_rzp_dead",
      razorpayShortUrl: "https://rzp.io/i/dead",
      plan,
    });

    const prisma = {
      organization: {
        findUnique: vi.fn().mockResolvedValue(org),
        update: vi.fn(),
      },
      subscription: {
        findFirst: vi.fn().mockResolvedValue(subscription),
        update: vi
          .fn()
          .mockResolvedValueOnce({
            ...subscription,
            razorpaySubId: null,
            razorpayShortUrl: null,
            plan,
          })
          .mockResolvedValueOnce({
            ...subscription,
            razorpaySubId: "sub_rzp_fresh",
            razorpayShortUrl: "https://rzp.io/i/fresh",
            plan,
          }),
      },
      plan: { update: vi.fn() },
    };

    const razorpay = {
      requireConfigured: vi.fn(),
      keyId: vi.fn().mockReturnValue("rzp_test_key"),
      fetchSubscription: vi.fn().mockResolvedValue(null),
      fetchPlan: vi.fn().mockResolvedValue({ id: "plan_ok" }),
      fetchCustomer: vi.fn().mockResolvedValue({ id: "cust_ok" }),
      createPlan: vi.fn(),
      createCustomer: vi.fn(),
      createSubscription: vi.fn().mockResolvedValue({
        id: "sub_rzp_fresh",
        short_url: "https://rzp.io/i/fresh",
      }),
    };

    const service = new SaasBillingService(prisma as never, razorpay as never);
    const result = await service.collectPayment("org_1");

    expect(prisma.subscription.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { razorpaySubId: null, razorpayShortUrl: null },
      }),
    );
    expect(razorpay.createSubscription).toHaveBeenCalled();
    expect(result.shortUrl).toBe("https://rzp.io/i/fresh");
  });
});

describe("SaasBillingService plan visibility", () => {
  it("listActivePlans returns only active public plans", async () => {
    const prisma = {
      plan: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "p1",
            slug: "starter",
            name: "Starter",
            description: null,
            priceMonthly: 499,
            priceYearly: 4999,
            maxOutlets: 1,
            maxTerminals: 2,
            maxUsers: 5,
          },
        ]),
      },
    };
    const service = new SaasBillingService(prisma as never, {} as never);
    const plans = await service.listActivePlans();

    expect(prisma.plan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: true, visibility: "public" },
      }),
    );
    expect(plans).toHaveLength(1);
    expect(plans[0].slug).toBe("starter");
    expect(plans[0].priceMonthly).toBe(499);
  });

  it("omits a public plan that is not in the catalog", async () => {
    const row = (slug: string, priceMonthly: number) => ({
      id: slug,
      slug,
      name: slug,
      description: null,
      priceMonthly,
      priceYearly: priceMonthly * 10,
      maxOutlets: 1,
      maxTerminals: 1,
      maxUsers: 1,
    });
    const prisma = {
      plan: {
        findMany: vi.fn().mockResolvedValue([row("special", 499), row("starter", 499)]),
      },
    };
    const service = new SaasBillingService(prisma as never, {} as never);
    const plans = await service.listActivePlans();
    expect(plans.map((p) => p.slug)).toEqual(["starter"]);
  });

  it("activatePlan rejects private plans", async () => {
    const prisma = {
      plan: {
        findUnique: vi.fn().mockResolvedValue({
          id: "p_priv",
          slug: "acme-deal",
          isActive: true,
          visibility: "private",
        }),
      },
    };
    const service = new SaasBillingService(prisma as never, {} as never);

    await expect(service.activatePlan("org_1", "acme-deal")).rejects.toMatchObject({
      status: 404,
      message: "Plan not found",
    });
  });

  it("activatePlan on a paying tenant keeps the current plan until first charge", async () => {
    const plan = makePlan({ id: "plan_pro", slug: "pro", visibility: "public", isActive: true, razorpayPlanIdMonthly: "rzp_plan_pro" });
    const current = makeSubscription({ status: "active", planId: "plan_1", razorpaySubId: "sub_rzp_old" });
    const prisma = {
      plan: { findUnique: vi.fn().mockResolvedValue(plan) },
      organization: { findUnique: vi.fn().mockResolvedValue(makeOrg({ razorpayCustomerId: "cust_ok" })) },
      subscription: {
        findFirst: vi.fn().mockResolvedValue(current),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ ...current, pendingRazorpaySubId: null }),
        update: vi.fn(),
      },
      subscriptionEntitlement: { deleteMany: vi.fn() },
      $transaction: vi.fn(),
    };
    const razorpay = {
      requireConfigured: vi.fn(),
      keyId: vi.fn().mockReturnValue("rzp_test_key"),
      fetchPlan: vi.fn().mockResolvedValue({ id: "rzp_plan_pro" }),
      fetchCustomer: vi.fn().mockResolvedValue({ id: "cust_ok" }),
      createSubscription: vi.fn().mockResolvedValue({ id: "sub_rzp_new", short_url: null }),
      cancelSubscription: vi.fn(),
    };
    const service = new SaasBillingService(prisma as never, razorpay as never);
    await service.activatePlan("org_1", "pro");

    expect(razorpay.cancelSubscription).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.subscription.update).toHaveBeenCalledWith({
      where: { id: "sub_1" },
      data: { pendingPlanId: "plan_pro", pendingRazorpaySubId: "sub_rzp_new", pendingBillingCycle: "monthly" },
    });
  });

  it("activatePlan rejects contact-sales plans", async () => {
    const prisma = {
      plan: {
        findUnique: vi.fn().mockResolvedValue({
          id: "p_ent",
          slug: "enterprise",
          name: "Enterprise",
          isActive: true,
          visibility: "public",
        }),
      },
      subscription: { findFirst: vi.fn() },
    };
    const service = new SaasBillingService(prisma as never, {} as never);

    await expect(service.activatePlan("org_1", "enterprise")).rejects.toMatchObject({
      status: 400,
    });
    expect(prisma.subscription.findFirst).not.toHaveBeenCalled();
  });

  it("collectPayment rejects a zero-priced plan instead of creating a Razorpay plan", async () => {
    const plan = makePlan({ slug: "enterprise", name: "Enterprise", priceMonthly: 0, razorpayPlanIdMonthly: null });
    const prisma = {
      organization: { findUnique: vi.fn().mockResolvedValue(makeOrg({ razorpayCustomerId: "cust_ok" })) },
      subscription: { findFirst: vi.fn().mockResolvedValue(makeSubscription({ plan })), update: vi.fn() },
      plan: { update: vi.fn() },
    };
    const razorpay = {
      requireConfigured: vi.fn(),
      fetchCustomer: vi.fn().mockResolvedValue({ id: "cust_ok" }),
      createPlan: vi.fn(),
      createSubscription: vi.fn(),
    };
    const service = new SaasBillingService(prisma as never, razorpay as never);

    await expect(service.collectPayment("org_1")).rejects.toMatchObject({ status: 400 });
    expect(razorpay.createPlan).not.toHaveBeenCalled();
    expect(razorpay.createSubscription).not.toHaveBeenCalled();
  });

  it("collectPayment rejects a contact-sales plan even when its DB row has a stale price", async () => {
    const plan = makePlan({ slug: "enterprise", name: "Enterprise", priceMonthly: 19999, razorpayPlanIdMonthly: null });
    const prisma = {
      organization: { findUnique: vi.fn().mockResolvedValue(makeOrg({ razorpayCustomerId: "cust_ok" })) },
      subscription: { findFirst: vi.fn().mockResolvedValue(makeSubscription({ plan })), update: vi.fn() },
      plan: { update: vi.fn() },
    };
    const razorpay = {
      requireConfigured: vi.fn(),
      fetchCustomer: vi.fn().mockResolvedValue({ id: "cust_ok" }),
      createPlan: vi.fn(),
      createSubscription: vi.fn(),
    };
    const service = new SaasBillingService(prisma as never, razorpay as never);

    await expect(service.collectPayment("org_1")).rejects.toMatchObject({ status: 400 });
    expect(razorpay.createPlan).not.toHaveBeenCalled();
    expect(razorpay.createSubscription).not.toHaveBeenCalled();
  });

  it("syncPlansToRazorpay skips zero-priced plans", async () => {
    const paid = makePlan({ razorpayPlanIdMonthly: "rzp_plan_starter" });
    const custom = makePlan({ id: "plan_ent", slug: "enterprise", priceMonthly: 0, razorpayPlanIdMonthly: null });
    const prisma = { plan: { findMany: vi.fn().mockResolvedValue([paid, custom]), update: vi.fn() } };
    const razorpay = {
      isConfigured: vi.fn().mockReturnValue(true),
      fetchPlan: vi.fn().mockResolvedValue({ id: "rzp_plan_starter" }),
      createPlan: vi.fn(),
    };
    const service = new SaasBillingService(prisma as never, razorpay as never);

    const synced = await service.syncPlansToRazorpay();

    expect(synced).toEqual({ monthly: ["starter"], yearly: [] });
    expect(razorpay.createPlan).not.toHaveBeenCalled();
  });

  it("activatePlan rejects inactive public plans", async () => {
    const prisma = {
      plan: {
        findUnique: vi.fn().mockResolvedValue({
          id: "p_off",
          slug: "starter",
          isActive: false,
          visibility: "public",
        }),
      },
    };
    const service = new SaasBillingService(prisma as never, {} as never);

    await expect(service.activatePlan("org_1", "starter")).rejects.toMatchObject({
      status: 404,
      message: "Plan not found",
    });
  });
});

describe("SaasBillingService webhooks", () => {
  function webhookPrisma(subscription: Record<string, unknown>) {
    return {
      subscription: {
        findFirst: vi.fn().mockImplementation(async ({ where }: { where: { OR?: Array<Record<string, string>> } }) => {
          const id = where.OR?.[0]?.razorpaySubId;
          if (!id) return subscription;
          return id === subscription.razorpaySubId || id === subscription.pendingRazorpaySubId
            ? subscription
            : null;
        }),
        findUnique: vi.fn().mockResolvedValue(subscription),
        update: vi.fn(),
      },
      organization: { update: vi.fn() },
      planFeature: { findMany: vi.fn().mockResolvedValue([]) },
      subscriptionEntitlement: { deleteMany: vi.fn() },
      $transaction: vi.fn(),
    };
  }

  it("ignores a cancel event for a superseded gateway subscription", async () => {
    const prisma = webhookPrisma(
      makeSubscription({ status: "active", razorpaySubId: "sub_rzp_new", pendingRazorpaySubId: null }),
    );
    const service = new SaasBillingService(prisma as never, {} as never);
    const result = await service.applyWebhook("subscription.cancelled", {
      subscription: {
        entity: {
          id: "sub_rzp_old",
          status: "cancelled",
          notes: { subscriptionId: "sub_1", organizationId: "org_1" },
        },
      },
    });
    expect(result).toEqual({ handled: false });
    expect(prisma.subscription.update).not.toHaveBeenCalled();
  });

  it("does not activate on an authenticated-only mandate", async () => {
    const prisma = webhookPrisma(makeSubscription({ status: "past_due", razorpaySubId: "sub_rzp_1" }));
    const service = new SaasBillingService(prisma as never, {} as never);
    const result = await service.applyWebhook("subscription.authenticated", {
      subscription: { entity: { id: "sub_rzp_1", status: "authenticated" } },
    });
    expect(result.status).toBeUndefined();
    expect(prisma.organization.update).not.toHaveBeenCalled();
  });

  it("promotes the pending plan on its first charge and cancels the old gateway sub", async () => {
    const prisma = webhookPrisma(
      makeSubscription({
        status: "active",
        planId: "plan_1",
        razorpaySubId: "sub_rzp_old",
        pendingPlanId: "plan_pro",
        pendingRazorpaySubId: "sub_rzp_new",
      }),
    );
    const razorpay = { cancelSubscription: vi.fn().mockResolvedValue(undefined) };
    const service = new SaasBillingService(prisma as never, razorpay as never);
    const result = await service.applyWebhook("subscription.charged", {
      subscription: { entity: { id: "sub_rzp_new", status: "active" } },
      payment: { entity: { id: "pay_1" } },
    });
    expect(result).toMatchObject({ handled: true, status: "active" });
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.subscription.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          planId: "plan_pro",
          razorpaySubId: "sub_rzp_new",
          pendingPlanId: null,
          pendingRazorpaySubId: null,
        }),
      }),
    );
    expect(razorpay.cancelSubscription).toHaveBeenCalledWith("sub_rzp_old");
  });
});

describe("SaasBillingService yearly billing", () => {
  const starter = () =>
    makePlan({
      priceYearly: 4999,
      razorpayPlanIdMonthly: "rzp_m",
      razorpayPlanIdYearly: null,
      visibility: "public",
      isActive: true,
    });

  function planPrisma() {
    return { plan: { update: vi.fn(), findMany: vi.fn() } };
  }

  it("ensureRazorpayPlan yearly creates a yearly plan at the yearly price and leaves the monthly id alone", async () => {
    const prisma = planPrisma();
    const razorpay = {
      requireConfigured: vi.fn(),
      fetchPlan: vi.fn(),
      createPlan: vi.fn().mockResolvedValue({ id: "rzp_y" }),
    };
    const service = new SaasBillingService(prisma as never, razorpay as never);

    await expect(service.ensureRazorpayPlan(starter() as never, "yearly")).resolves.toBe("rzp_y");
    expect(razorpay.createPlan).toHaveBeenCalledWith(
      expect.objectContaining({ amountPaise: 499900, period: "yearly" }),
    );
    expect(prisma.plan.update).toHaveBeenCalledWith({
      where: { id: "plan_1" },
      data: { razorpayPlanIdYearly: "rzp_y" },
    });
  });

  it("ensureRazorpayPlan monthly uses the monthly price and reuses a live stored id", async () => {
    const prisma = planPrisma();
    const razorpay = {
      requireConfigured: vi.fn(),
      fetchPlan: vi.fn().mockResolvedValue({ id: "rzp_m" }),
      createPlan: vi.fn(),
    };
    const service = new SaasBillingService(prisma as never, razorpay as never);

    await expect(service.ensureRazorpayPlan(starter() as never)).resolves.toBe("rzp_m");
    expect(razorpay.fetchPlan).toHaveBeenCalledWith("rzp_m");
    expect(razorpay.createPlan).not.toHaveBeenCalled();
    expect(prisma.plan.update).not.toHaveBeenCalled();
  });

  it("ensureRazorpayPlan yearly recreates a missing stored yearly id", async () => {
    const prisma = planPrisma();
    const razorpay = {
      requireConfigured: vi.fn(),
      fetchPlan: vi.fn().mockResolvedValue(null),
      createPlan: vi.fn().mockResolvedValue({ id: "rzp_y2" }),
    };
    const service = new SaasBillingService(prisma as never, razorpay as never);

    const plan = { ...starter(), razorpayPlanIdYearly: "rzp_y_gone" };
    await expect(service.ensureRazorpayPlan(plan as never, "yearly")).resolves.toBe("rzp_y2");
    expect(razorpay.fetchPlan).toHaveBeenCalledWith("rzp_y_gone");
    expect(prisma.plan.update).toHaveBeenCalledTimes(1);
  });

  it("ensureRazorpayPlan yearly rejects contact-sales and plans without a yearly price", async () => {
    const razorpay = { requireConfigured: vi.fn(), fetchPlan: vi.fn(), createPlan: vi.fn() };
    const service = new SaasBillingService(planPrisma() as never, razorpay as never);

    const enterprise = makePlan({ slug: "enterprise", name: "Enterprise", priceMonthly: 19999, priceYearly: 199999 });
    const special = makePlan({ slug: "special_plan", name: "Special Plan", priceMonthly: 499, priceYearly: 0 });
    await expect(service.ensureRazorpayPlan(enterprise as never, "yearly")).rejects.toMatchObject({ status: 400 });
    await expect(service.ensureRazorpayPlan(special as never, "yearly")).rejects.toMatchObject({ status: 400 });
    expect(razorpay.createPlan).not.toHaveBeenCalled();
  });

  it("syncPlansToRazorpay syncs monthly and yearly per plan, skipping contact-sales", async () => {
    const plans = [
      starter(),
      makePlan({ id: "p_special", slug: "special_plan", priceMonthly: 499, priceYearly: 0, razorpayPlanIdMonthly: "rzp_s" }),
      makePlan({ id: "p_ent", slug: "enterprise", priceMonthly: 19999, priceYearly: 199999 }),
      makePlan({ id: "p_hosp", slug: "hospitality", priceMonthly: 0, priceYearly: 0 }),
    ];
    const prisma = { plan: { findMany: vi.fn().mockResolvedValue(plans), update: vi.fn() } };
    const razorpay = {
      isConfigured: vi.fn().mockReturnValue(true),
      requireConfigured: vi.fn(),
      fetchPlan: vi.fn().mockImplementation(async (id: string) => ({ id })),
      createPlan: vi.fn().mockResolvedValue({ id: "rzp_y" }),
    };
    const service = new SaasBillingService(prisma as never, razorpay as never);

    await expect(service.syncPlansToRazorpay()).resolves.toEqual({
      monthly: ["starter", "special_plan"],
      yearly: ["starter"],
    });
    expect(razorpay.createPlan).toHaveBeenCalledTimes(1);
    expect(razorpay.createPlan).toHaveBeenCalledWith(expect.objectContaining({ period: "yearly" }));
  });

  it("collectPayment with yearly uses the yearly plan, 10 cycles, and persists the cycle", async () => {
    const plan = { ...starter(), razorpayPlanIdYearly: "rzp_y" };
    const subscription = makeSubscription({ plan });
    const prisma = {
      organization: { findUnique: vi.fn().mockResolvedValue(makeOrg({ razorpayCustomerId: "cust_ok" })) },
      subscription: {
        findFirst: vi.fn().mockResolvedValue(subscription),
        update: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          ...subscription,
          ...data,
        })),
      },
      plan: { update: vi.fn() },
    };
    const razorpay = {
      requireConfigured: vi.fn(),
      keyId: vi.fn().mockReturnValue("rzp_test_key"),
      fetchPlan: vi.fn().mockResolvedValue({ id: "rzp_y" }),
      fetchCustomer: vi.fn().mockResolvedValue({ id: "cust_ok" }),
      createSubscription: vi.fn().mockResolvedValue({ id: "sub_rzp_y", short_url: null }),
    };
    const service = new SaasBillingService(prisma as never, razorpay as never);
    await service.collectPayment("org_1", "yearly");

    expect(razorpay.createSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ planId: "rzp_y", totalCount: 10 }),
    );
    expect(prisma.subscription.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ billingCycle: "yearly" }) }),
    );
  });

  it("collectPayment retires an unpaid checkout for the other cycle", async () => {
    const plan = { ...starter(), razorpayPlanIdYearly: "rzp_y" };
    const subscription = makeSubscription({ status: "past_due", razorpaySubId: "sub_rzp_monthly", plan });
    const prisma = {
      organization: { findUnique: vi.fn().mockResolvedValue(makeOrg({ razorpayCustomerId: "cust_ok" })) },
      subscription: {
        findFirst: vi.fn().mockResolvedValue(subscription),
        update: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          ...subscription,
          ...data,
        })),
      },
      plan: { update: vi.fn() },
    };
    const razorpay = {
      requireConfigured: vi.fn(),
      keyId: vi.fn().mockReturnValue("rzp_test_key"),
      fetchSubscription: vi.fn().mockResolvedValue({ id: "sub_rzp_monthly", status: "created" }),
      cancelSubscription: vi.fn(),
      fetchPlan: vi.fn().mockResolvedValue({ id: "rzp_y" }),
      fetchCustomer: vi.fn().mockResolvedValue({ id: "cust_ok" }),
      createSubscription: vi.fn().mockResolvedValue({ id: "sub_rzp_y", short_url: null }),
    };
    const service = new SaasBillingService(prisma as never, razorpay as never);
    const result = await service.collectPayment("org_1", "yearly");

    expect(razorpay.cancelSubscription).toHaveBeenCalledWith("sub_rzp_monthly");
    expect(result.razorpaySubId).toBe("sub_rzp_y");
  });

  it("activatePlan yearly on a plan without a yearly price fails before touching the subscription", async () => {
    const special = makePlan({ slug: "special_plan", priceYearly: 0, visibility: "public", isActive: true });
    const prisma = {
      plan: { findUnique: vi.fn().mockResolvedValue(special) },
      subscription: { findFirst: vi.fn().mockResolvedValue(makeSubscription()), update: vi.fn() },
      $transaction: vi.fn(),
    };
    const service = new SaasBillingService(prisma as never, {} as never);

    await expect(service.activatePlan("org_1", "special_plan", "yearly")).rejects.toMatchObject({ status: 400 });
    expect(prisma.subscription.update).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("activatePlan switching only the cycle on a paying tenant starts a pending change", async () => {
    const plan = { ...starter(), razorpayPlanIdYearly: "rzp_y" };
    const current = makeSubscription({ status: "active", planId: "plan_1", razorpaySubId: "sub_rzp_old" });
    const prisma = {
      plan: { findUnique: vi.fn().mockResolvedValue(plan) },
      organization: { findUnique: vi.fn().mockResolvedValue(makeOrg({ razorpayCustomerId: "cust_ok" })) },
      subscription: {
        findFirst: vi.fn().mockResolvedValue(current),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ ...current, pendingRazorpaySubId: null }),
        update: vi.fn(),
      },
      $transaction: vi.fn(),
    };
    const razorpay = {
      requireConfigured: vi.fn(),
      keyId: vi.fn().mockReturnValue("rzp_test_key"),
      fetchPlan: vi.fn().mockResolvedValue({ id: "rzp_y" }),
      fetchCustomer: vi.fn().mockResolvedValue({ id: "cust_ok" }),
      createSubscription: vi.fn().mockResolvedValue({ id: "sub_rzp_y", short_url: null }),
      cancelSubscription: vi.fn(),
    };
    const service = new SaasBillingService(prisma as never, razorpay as never);
    await service.activatePlan("org_1", "starter", "yearly");

    expect(razorpay.cancelSubscription).not.toHaveBeenCalled();
    expect(razorpay.createSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ planId: "rzp_y", totalCount: 10 }),
    );
    expect(prisma.subscription.update).toHaveBeenCalledWith({
      where: { id: "sub_1" },
      data: { pendingPlanId: "plan_1", pendingRazorpaySubId: "sub_rzp_y", pendingBillingCycle: "yearly" },
    });
  });
});

describe("SaasBillingService webhook period end", () => {
  function prismaFor(subscription: Record<string, unknown>) {
    return {
      subscription: {
        findFirst: vi.fn().mockResolvedValue(subscription),
        findUnique: vi.fn().mockResolvedValue(subscription),
        update: vi.fn(),
      },
      organization: { update: vi.fn() },
      planFeature: { findMany: vi.fn().mockResolvedValue([]) },
      subscriptionEntitlement: { deleteMany: vi.fn() },
      $transaction: vi.fn(),
    };
  }
  const updatedData = (prisma: ReturnType<typeof prismaFor>) =>
    prisma.subscription.update.mock.calls.at(-1)![0].data as Record<string, unknown>;

  it("uses Razorpay current_end when present", async () => {
    const prisma = prismaFor(makeSubscription({ status: "past_due", razorpaySubId: "sub_rzp_1", billingCycle: "yearly" }));
    const service = new SaasBillingService(prisma as never, {} as never);
    await service.applyWebhook("subscription.charged", {
      subscription: { entity: { id: "sub_rzp_1", status: "active", current_end: 1_800_000_000 } },
    });
    expect(updatedData(prisma).currentPeriodEnd).toEqual(new Date(1_800_000_000 * 1000));
  });

  it("falls back to one year for a yearly subscription without current_end", async () => {
    const prisma = prismaFor(makeSubscription({ status: "past_due", razorpaySubId: "sub_rzp_1", billingCycle: "yearly" }));
    const service = new SaasBillingService(prisma as never, {} as never);
    await service.applyWebhook("subscription.activated", {
      subscription: { entity: { id: "sub_rzp_1", status: "active" } },
    });
    const end = updatedData(prisma).currentPeriodEnd as Date;
    const days = (end.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(363);
    expect(days).toBeLessThan(367);
    expect(updatedData(prisma).status).toBe("active");
  });

  it("falls back to one month for a monthly subscription", async () => {
    const prisma = prismaFor(makeSubscription({ status: "past_due", razorpaySubId: "sub_rzp_1" }));
    const service = new SaasBillingService(prisma as never, {} as never);
    await service.applyWebhook("subscription.charged", {
      subscription: { entity: { id: "sub_rzp_1", status: "active" } },
    });
    const days = ((updatedData(prisma).currentPeriodEnd as Date).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(27);
    expect(days).toBeLessThan(32);
  });

  it("does not move the period end on a halt", async () => {
    const prisma = prismaFor(makeSubscription({ status: "active", razorpaySubId: "sub_rzp_1", billingCycle: "yearly" }));
    const service = new SaasBillingService(prisma as never, {} as never);
    await service.applyWebhook("subscription.halted", {
      subscription: { entity: { id: "sub_rzp_1", status: "halted" } },
    });
    expect(updatedData(prisma)).toEqual({ status: "suspended" });
  });

  it("applies the pending cycle with the pending plan on first charge", async () => {
    const prisma = prismaFor(
      makeSubscription({
        status: "active",
        razorpaySubId: "sub_rzp_old",
        pendingPlanId: "plan_pro",
        pendingRazorpaySubId: "sub_rzp_new",
        pendingBillingCycle: "yearly",
      }),
    );
    const service = new SaasBillingService(prisma as never, { cancelSubscription: vi.fn().mockResolvedValue(null) } as never);
    await service.applyWebhook("subscription.charged", {
      subscription: { entity: { id: "sub_rzp_new", status: "active" } },
    });
    const data = updatedData(prisma);
    expect(data).toMatchObject({ planId: "plan_pro", billingCycle: "yearly", pendingBillingCycle: null });
    const days = ((data.currentPeriodEnd as Date).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(363);
  });
});

describe("SaasBillingService payment grace", () => {
  const pending = { subscription: { entity: { id: "sub_rzp_1", status: "pending" } } };
  function run(subscription: Record<string, unknown>, event: string, payload: Record<string, unknown>) {
    const prisma = {
      subscription: {
        findFirst: vi.fn().mockResolvedValue(subscription),
        update: vi.fn(),
      },
      organization: { update: vi.fn() },
    };
    const service = new SaasBillingService(prisma as never, {} as never);
    return service.applyWebhook(event, payload).then(
      () => prisma.subscription.update.mock.calls.at(-1)![0].data as Record<string, unknown>,
    );
  }

  it("starts PAYMENT_GRACE_DAYS of grace on the first failed renewal", async () => {
    const data = await run(
      makeSubscription({ status: "active", razorpaySubId: "sub_rzp_1", graceUntil: null }),
      "subscription.pending",
      pending,
    );
    expect(data.status).toBe("past_due");
    const days = ((data.graceUntil as Date).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeCloseTo(PAYMENT_GRACE_DAYS, 1);
  });

  it("does not extend grace on Razorpay retry events", async () => {
    const data = await run(
      makeSubscription({ status: "past_due", razorpaySubId: "sub_rzp_1", graceUntil: new Date() }),
      "subscription.pending",
      pending,
    );
    expect(data).not.toHaveProperty("graceUntil");
  });

  it("does not grant grace to a first checkout that never paid", async () => {
    const data = await run(
      makeSubscription({ status: "past_due", razorpaySubId: "sub_rzp_1", graceUntil: null }),
      "subscription.pending",
      pending,
    );
    expect(data).not.toHaveProperty("graceUntil");
  });

  it("clears grace when a retry charge succeeds", async () => {
    const data = await run(
      makeSubscription({ status: "past_due", razorpaySubId: "sub_rzp_1", graceUntil: new Date() }),
      "subscription.charged",
      { subscription: { entity: { id: "sub_rzp_1", status: "active" } } },
    );
    expect(data).toMatchObject({ status: "active", graceUntil: null });
  });
});
