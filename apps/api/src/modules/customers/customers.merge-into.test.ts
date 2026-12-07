import { NotFoundException } from "@nestjs/common";
import type { Customer } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { CustomersService } from "./customers.service";

function customer(over: Pick<Customer, "id" | "organizationId"> & Partial<Customer>): Customer {
  return {
    name: "Asha",
    phone: "+919876543210",
    email: null,
    loyaltyTierId: null,
    loyaltyPoints: 1,
    stampCount: 0,
    createdAt: new Date("2024-01-01T00:00:00Z"),
    anonymizedAt: null,
    ...over,
  } as Customer;
}

function setup(rows: Customer[]) {
  const orderUpdates: Array<{ where: { customerId: { in: string[] } }; data: { customerId: string } }> = [];
  const prisma = {
    customer: {
      findMany: vi.fn(async () => rows),
      deleteMany: vi.fn(async () => ({ count: 1 })),
      update: vi.fn(async () => rows[0]),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<void>) =>
      fn({
        order: { updateMany: vi.fn(async (args) => { orderUpdates.push(args); }) },
        loyaltyTransaction: { updateMany: vi.fn(async () => ({ count: 0 })) },
        couponUsage: { updateMany: vi.fn(async () => ({ count: 0 })) },
        consentRecord: { updateMany: vi.fn(async () => ({ count: 0 })) },
        guestOrgMembership: {
          findUnique: vi.fn(async () => null),
          findMany: vi.fn(async () => []),
        },
        customer: {
          deleteMany: vi.fn(async () => ({ count: 1 })),
          update: vi.fn(async () => rows[0]),
        },
      }),
    ),
  };
  const audit = { log: vi.fn(async () => undefined) };
  const service = new CustomersService(prisma as never, audit as never, {} as never, {} as never);
  return { service, prisma, orderUpdates };
}

describe("CustomersService.mergeInto", () => {
  it("refuses another restaurant and moves the chosen customer onto the kept one", async () => {
    const keep = customer({ id: "keep", organizationId: "org_a" });
    const other = customer({ id: "other", organizationId: "org_b", name: "Other" });
    const cross = setup([keep, other]);

    await expect(cross.service.mergeInto("org_a", "keep", "other", "actor")).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(cross.prisma.$transaction).not.toHaveBeenCalled();

    const same = setup([
      keep,
      customer({ id: "dup", organizationId: "org_a", name: "Duplicate", phone: "+919111111111" }),
    ]);
    await expect(same.service.mergeInto("org_a", "keep", "dup", "actor")).resolves.toEqual({
      keepId: "keep",
      mergedId: "dup",
    });
    expect(same.orderUpdates).toEqual([
      {
        where: { organizationId: "org_a", customerId: { in: ["dup"] } },
        data: { customerId: "keep" },
      },
    ]);
  });
});
