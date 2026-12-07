import { describe, expect, it, vi } from "vitest";
import { BadRequestException } from "@nestjs/common";
import { AuthService } from "./auth.service";

function service(findFirst: ReturnType<typeof vi.fn>) {
  const svc = Object.create(AuthService.prototype) as AuthService;
  const provisionTenant = vi.fn().mockResolvedValue({
    organizationId: "org_new",
    adminUrl: "https://admin.cullinos.com",
  });
  Object.assign(svc, {
    prisma: { user: { findFirst } },
    provisioning: { provisionTenant },
    mail: { sendOwnerCredentials: vi.fn().mockResolvedValue(true) },
    msg91: { sendTransactionalSms: vi.fn().mockResolvedValue({ sent: false }) },
    logger: { warn: vi.fn() },
  });
  return { svc, provisionTenant };
}

const input = {
  companyName: "Happy House",
  ownerName: "Ada",
  ownerEmail: "ada@example.com",
  ownerPhone: "+919876543210",
};

describe("registerOwner deleted accounts", () => {
  it("allows an email whose only user row is soft-deleted", async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const { svc, provisionTenant } = service(findFirst);
    const result = await svc.registerOwner(input);
    expect(findFirst).toHaveBeenCalledWith({
      where: { email: "ada@example.com", deletedAt: null },
    });
    expect(provisionTenant).toHaveBeenCalled();
    expect(result.success).toBe(true);
  });

  it("rejects an email that still belongs to a live user", async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: "user_live" });
    const { svc, provisionTenant } = service(findFirst);
    await expect(svc.registerOwner(input)).rejects.toBeInstanceOf(BadRequestException);
    expect(provisionTenant).not.toHaveBeenCalled();
  });
});
