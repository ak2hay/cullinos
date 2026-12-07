import { describe, expect, it, vi } from "vitest";
import { OutletAccessService } from "./outlet-access.service";

describe("OutletAccessService.grantCreatedOutlet", () => {
  it("adds the new outlet when the caller is already limited to other outlets", async () => {
    const create = vi.fn().mockResolvedValue({ id: "ou_new" });
    const prisma = {
      outletUser: {
        findFirst: vi.fn().mockResolvedValue({ id: "ou_old" }),
        create,
      },
    };
    const service = new OutletAccessService(prisma as never);
    await service.grantCreatedOutlet("user_1", "org_1", "outlet_new");
    expect(create).toHaveBeenCalledWith({ data: { userId: "user_1", outletId: "outlet_new" } });
  });

  it("leaves an unrestricted caller unrestricted", async () => {
    const create = vi.fn();
    const prisma = {
      outletUser: {
        findFirst: vi.fn().mockResolvedValue(null),
        create,
      },
    };
    const service = new OutletAccessService(prisma as never);
    await service.grantCreatedOutlet("user_1", "org_1", "outlet_new");
    expect(create).not.toHaveBeenCalled();
  });
});
