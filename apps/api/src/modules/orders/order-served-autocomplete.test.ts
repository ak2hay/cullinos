import { describe, expect, it, vi } from "vitest";
import { OrdersService } from "./orders.service";

function setup(order: { status: string; total: number } | null, paid: number) {
  const prisma = {
    order: { findFirst: vi.fn(async () => order) },
    payment: { aggregate: vi.fn(async () => ({ _sum: { amount: paid } })) },
  };
  const service = new OrdersService(prisma as never, {} as never);
  const update = vi
    .spyOn(service, "updateStatus")
    .mockResolvedValue({ id: "o1", status: "COMPLETED" } as never);
  return { service, update };
}

describe("completeIfServedAndPaid", () => {
  it("completes a served order that is fully paid", async () => {
    const { service, update } = setup({ status: "served", total: 450 }, 450);
    expect(await service.completeIfServedAndPaid("org_1", "o1")).toMatchObject({
      status: "COMPLETED",
    });
    expect(update).toHaveBeenCalledWith("org_1", "o1", "completed");
  });

  it("completes a served order with nothing to pay", async () => {
    const { service, update } = setup({ status: "served", total: 0 }, 0);
    await service.completeIfServedAndPaid("org_1", "o1");
    expect(update).toHaveBeenCalledOnce();
  });

  it("leaves a served order with a balance as served", async () => {
    const { service, update } = setup({ status: "served", total: 450 }, 200);
    expect(await service.completeIfServedAndPaid("org_1", "o1")).toBeNull();
    expect(update).not.toHaveBeenCalled();
  });

  it("ignores orders that are not served or not in this org", async () => {
    for (const order of [{ status: "ready", total: 0 }, null]) {
      const { service, update } = setup(order, 0);
      expect(await service.completeIfServedAndPaid("org_1", "o1")).toBeNull();
      expect(update).not.toHaveBeenCalled();
    }
  });
});
