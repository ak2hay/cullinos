import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { PlatformTeamService, type PlatformActor } from "./platform-team.service";

const actor: PlatformActor = { sub: "owner_1", organizationId: "org_platform", email: "boss@rkyves.com" };

function member(overrides: Record<string, unknown> = {}) {
  return {
    id: "u_2",
    email: "ops@rkyves.com",
    name: "Ops",
    phone: null,
    status: "active",
    platformRole: "support",
    mustChangePassword: false,
    lastLoginAt: null,
    createdAt: new Date("2026-09-01T00:00:00Z"),
    ...overrides,
  };
}

function setup(opts: { target?: ReturnType<typeof member> | null; otherOwners?: number; existing?: unknown } = {}) {
  const prisma = {
    user: {
      findFirst: vi.fn(async (args: { where: { id?: unknown } }) =>
        typeof args.where.id === "string"
          ? opts.target === undefined
            ? member()
            : opts.target
          : (opts.existing ?? null),
      ),
      findMany: vi.fn(async () => [member()]),
      count: vi.fn(async () => opts.otherOwners ?? 0),
      create: vi.fn(async (args: { data: Record<string, unknown> }) =>
        member({ ...args.data, id: "u_new" }),
      ),
      update: vi.fn(async (args: { data: Record<string, unknown> }) =>
        member({ ...(opts.target ?? {}), ...args.data }),
      ),
    },
    platformEmployee: {
      findUnique: vi.fn(async () => null),
      update: vi.fn(async () => ({ employeeCode: "RKY-000007" })),
    },
    tenantAccessGrant: { updateMany: vi.fn(async () => ({ count: 0 })) },
    supportLoginCredential: { updateMany: vi.fn(async () => ({ count: 0 })) },
  };
  const mail = { sendPlatformStaffInvite: vi.fn(async () => true) };
  const sessions = { revokeAllForUser: vi.fn(async () => undefined) };
  const audit = { log: vi.fn(async () => ({})) };
  const iam = { createEmployee: vi.fn(async () => ({ employeeCode: "RKY-000042" })) };
  const access = { invalidate: vi.fn() };
  const service = new PlatformTeamService(
    prisma as never,
    mail as never,
    sessions as never,
    audit as never,
    iam as never,
    access as never,
  );
  return { service, prisma, mail, sessions, audit, iam, access };
}

describe("PlatformTeamService", () => {
  it("invites staff into the actor's platform org with a forced password change", async () => {
    const { service, prisma, mail, audit, iam } = setup();
    const res = await service.invite(actor, {
      email: " New@Rkyves.com ",
      name: "New Person",
      platformRole: "sales",
    });
    const data = prisma.user.create.mock.calls[0]![0].data;
    expect(data).toMatchObject({
      organizationId: "org_platform",
      email: "new@rkyves.com",
      isSuperAdmin: true,
      platformRole: "sales",
      mustChangePassword: true,
    });
    expect(res.emailSent).toBe(true);
    expect(res.temporaryPassword).toBeUndefined();
    expect(mail.sendPlatformStaffInvite).toHaveBeenCalledOnce();
    expect(iam.createEmployee).toHaveBeenCalledWith("u_new", expect.objectContaining({ title: null }));
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "platform.team_invite",
        userId: "owner_1",
        metadata: expect.objectContaining({ employeeCode: "RKY-000042" }),
      }),
    );
  });

  it("rejects invites for tenant emails and existing staff", async () => {
    await expect(
      setup({ existing: { id: "t1", isSuperAdmin: false } }).service.invite(actor, {
        email: "owner@restaurant.com",
        name: "Owner",
        platformRole: "viewer",
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      setup({ existing: { id: "s1", isSuperAdmin: true } }).service.invite(actor, {
        email: "ops@rkyves.com",
        name: "Ops",
        platformRole: "viewer",
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("rejects unknown roles", async () => {
    await expect(
      setup().service.invite(actor, { email: "a@rkyves.com", name: "A", platformRole: "root" }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("blocks changing your own role or deactivating yourself", async () => {
    const { service } = setup();
    await expect(service.changeRole(actor, "owner_1", "viewer")).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.deactivate(actor, "owner_1")).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("protects the last active owner", async () => {
    const target = member({ id: "u_owner2", platformRole: "owner" });
    await expect(
      setup({ target, otherOwners: 0 }).service.changeRole(actor, "u_owner2", "support"),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      setup({ target, otherOwners: 0 }).service.deactivate(actor, "u_owner2"),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("revokes sessions on role change and deactivation", async () => {
    const a = setup({ target: member() });
    await a.service.changeRole(actor, "u_2", "finance");
    expect(a.sessions.revokeAllForUser).toHaveBeenCalledWith("u_2");
    expect(a.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "platform.team_role_change",
        metadata: expect.objectContaining({ from: "support", to: "finance" }),
      }),
    );

    expect(a.access.invalidate).toHaveBeenCalledWith("u_2");

    const b = setup({ target: member() });
    await b.service.deactivate(actor, "u_2", "left company");
    expect(b.sessions.revokeAllForUser).toHaveBeenCalledWith("u_2");
    expect(b.prisma.tenantAccessGrant.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "u_2", status: { in: ["pending", "active"] } } }),
    );
  });

  it("re-onboards a previously deleted employee instead of rejecting the email", async () => {
    const { service, prisma, mail } = setup({
      existing: { id: "u_old", isSuperAdmin: true, deletedAt: new Date() },
    });
    const res = await service.invite(actor, { email: "back@rkyves.com", name: "Back Again", platformRole: "support" });
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "u_old" },
        data: expect.objectContaining({ deletedAt: null, status: "active", mustChangePassword: true }),
      }),
    );
    expect(prisma.platformEmployee.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ employmentStatus: "active", exitedAt: null }) }),
    );
    expect(res.emailSent).toBe(true);
    expect(res.temporaryPassword).toBeUndefined();
    expect(mail.sendPlatformStaffInvite).toHaveBeenCalledOnce();
  });

  it("returns the temporary password only when the invite email fails", async () => {
    const { service, mail } = setup();
    mail.sendPlatformStaffInvite.mockResolvedValueOnce(false);
    const res = await service.invite(actor, {
      email: "fail@rkyves.com",
      name: "Fail Mail",
      platformRole: "sales",
    });
    expect(res.emailSent).toBe(false);
    expect(res.temporaryPassword).toHaveLength(14);
  });

  it("edits name and email, rejecting an email someone else uses", async () => {
    const ok = setup({ target: member() });
    await ok.service.update(actor, "u_2", { name: " Ops Lead ", email: "Lead@Rkyves.com" });
    expect(ok.prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: "Ops Lead", email: "lead@rkyves.com" } }),
    );
    expect(ok.sessions.revokeAllForUser).toHaveBeenCalledWith("u_2");

    const taken = setup({ target: member(), existing: { id: "someone" } });
    await expect(taken.service.update(actor, "u_2", { email: "taken@rkyves.com" })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it("soft-deletes a member and signs them out", async () => {
    const { service, prisma, sessions, audit } = setup({ target: member() });
    await service.markDeleted(actor, "u_2");
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "inactive", deletedAt: expect.any(Date) }) }),
    );
    expect(sessions.revokeAllForUser).toHaveBeenCalledWith("u_2");
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: "platform.team_delete" }));
  });

  it("resends an invite with the welcome wording", async () => {
    const { service, mail, audit } = setup({ target: member() });
    await service.resendInvite(actor, "u_2");
    expect(mail.sendPlatformStaffInvite).toHaveBeenCalledWith(expect.objectContaining({ reset: false }));
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: "platform.team_resend_invite" }));
  });

  it("resets a member's password and signs them out", async () => {
    const { service, sessions, mail } = setup({ target: member() });
    const res = await service.resetPassword(actor, "u_2");
    expect(res.temporaryPassword).toHaveLength(14);
    expect(sessions.revokeAllForUser).toHaveBeenCalledWith("u_2");
    expect(mail.sendPlatformStaffInvite).toHaveBeenCalledWith(
      expect.objectContaining({ reset: true }),
    );
  });
});
