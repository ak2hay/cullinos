import { describe, expect, it, vi } from "vitest";
import { TABLE_IDLE_MS, TableIdleReleaseService } from "./table-idle-release.service";

const NOW = new Date("2026-12-07T12:00:00Z");
const CUTOFF = new Date(NOW.getTime() - TABLE_IDLE_MS);

function setup(opts: { found: string[]; stillIdle: Record<string, boolean>; merged?: string[] }) {
  const tx = {
    table: {
      updateMany: vi.fn(
        async ({ where }: { where: { id?: string; mergedIntoTableId?: string } }) => ({
          count: where.id ? (opts.stillIdle[where.id] ? 1 : 0) : (opts.merged?.length ?? 0),
        }),
      ),
      findMany: vi.fn(async () => (opts.merged ?? []).map((id) => ({ id }))),
    },
    tableSession: { updateMany: vi.fn(async () => ({ count: 1 })) },
  };
  const prisma = {
    table: {
      findMany: vi.fn(async () =>
        opts.found.map((id) => ({ id, section: { floor: { outletId: "outlet_1" } } })),
      ),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const ws = { emitToOutlet: vi.fn() };
  const service = new TableIdleReleaseService(prisma as never, ws as never);
  return { service, prisma, tx, ws };
}

describe("TableIdleReleaseService", () => {
  it("only scans busy, unmerged tables with no activity since the 2 h cutoff", async () => {
    const { service, prisma } = setup({ found: [], stillIdle: {} });
    await service.releaseIdleTables(NOW);
    const where = prisma.table.findMany.mock.calls[0][0].where;
    expect(where.status).toEqual({ in: ["occupied", "billing", "cleaning"] });
    expect(where.updatedAt).toEqual({ lt: CUTOFF });
    expect(where.mergedIntoTableId).toBeNull();
    expect(where.tableSessions).toEqual({ none: { startedAt: { gte: CUTOFF } } });
    expect(where.orders).toEqual({ none: { updatedAt: { gte: CUTOFF } } });
    expect(where.serviceRequests).toEqual({ none: { updatedAt: { gte: CUTOFF } } });
  });

  it("frees idle tables, closes their sessions and merged tables, and notifies the outlet", async () => {
    const { service, tx, ws } = setup({ found: ["t1"], stillIdle: { t1: true }, merged: ["t2"] });
    const released = await service.releaseIdleTables(NOW);
    expect(released).toEqual(["t1", "t2"]);
    expect(tx.table.updateMany.mock.calls[0][0]).toEqual({
      where: {
        id: "t1",
        status: { in: ["occupied", "billing", "cleaning"] },
        updatedAt: { lt: CUTOFF },
      },
      data: { status: "available" },
    });
    expect(tx.tableSession.updateMany).toHaveBeenCalledWith({
      where: { tableId: "t1", status: "active" },
      data: { status: "closed", endedAt: NOW },
    });
    expect(ws.emitToOutlet).toHaveBeenCalledTimes(2);
  });

  it("skips a table touched between the scan and the update", async () => {
    const { service, tx, ws } = setup({ found: ["t1"], stillIdle: { t1: false } });
    expect(await service.releaseIdleTables(NOW)).toEqual([]);
    expect(tx.tableSession.updateMany).not.toHaveBeenCalled();
    expect(ws.emitToOutlet).not.toHaveBeenCalled();
  });
});
