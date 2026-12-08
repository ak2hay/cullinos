import { describe, expect, it, vi } from "vitest";
import { OrganizationsService } from "./organizations.service";

function getWith(subscription: Record<string, unknown>) {
  const prisma = {
    organization: {
      findUnique: vi.fn(async () => ({ id: "org_1", name: "Org", settings: { settings: {} } })),
    },
    subscription: {
      findFirst: vi.fn(async () => ({ plan: null, entitlements: [{ module: "pos" }], ...subscription })),
    },
  };
  return new OrganizationsService(prisma as never, {} as never).get("org_1");
}

describe("OrganizationsService.get payment grace", () => {
  it("keeps a past_due tenant active until graceUntil", async () => {
    const org = await getWith({ status: "past_due", graceUntil: new Date(Date.now() + 86_400_000) });
    expect(org?.subscriptionActive).toBe(true);
    expect(org?.enabledModules).toEqual(["pos"]);
  });

  it("locks a past_due tenant once grace has passed or was never set", async () => {
    expect((await getWith({ status: "past_due", graceUntil: new Date(Date.now() - 1000) }))?.subscriptionActive).toBe(false);
    expect((await getWith({ status: "past_due", graceUntil: null }))?.subscriptionActive).toBe(false);
  });
});
