import { describe, expect, it, vi } from "vitest";
import { PaymentsService } from "./payments.service";

function service(status: string) {
  const completeIfServedAndPaid = vi.fn().mockResolvedValue(null);
  const prisma = { order: { findUnique: vi.fn().mockResolvedValue({ organizationId: "org_1", status }) } };
  const moduleRef = { get: vi.fn().mockReturnValue({ completeIfServedAndPaid }) };
  const svc = new PaymentsService(prisma as never, {} as never, {} as never, undefined, moduleRef as never);
  return { svc: svc as unknown as { completeIfServed(id: string): Promise<void> }, completeIfServedAndPaid };
}

describe("PaymentsService.completeIfServed", () => {
  it("completes a served order once it is paid", async () => {
    const { svc, completeIfServedAndPaid } = service("served");
    await svc.completeIfServed("order_1");
    expect(completeIfServedAndPaid).toHaveBeenCalledWith("org_1", "order_1");
  });
  it("leaves orders the kitchen has not served", async () => {
    const { svc, completeIfServedAndPaid } = service("preparing");
    await svc.completeIfServed("order_1");
    expect(completeIfServedAndPaid).not.toHaveBeenCalled();
  });
});
