import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../common/redis/redis.service";
import { WebsocketGateway } from "../../websocket/websocket.gateway";
import { releaseMergedTables } from "./table-merge.util";

export const TABLE_IDLE_MS = 2 * 60 * 60 * 1000;
const INTERVAL_MS = 10 * 60 * 1000;
const LOCK_KEY = "job-lock:table-idle-release";
// Reserved tables are left alone so upcoming reservations are not wiped.
const RELEASABLE = ["occupied", "billing", "cleaning"] as const;

/** Every 10 min, frees tables with no activity (table change, guest session, order change,
 *  service request) for 2 h. Open orders are not touched: they stay in Orders > Current. */
@Injectable()
export class TableIdleReleaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TableIdleReleaseService.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private prisma: PrismaService,
    private ws: WebsocketGateway,
    @Optional() private redis?: RedisService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.runScheduledPass(), INTERVAL_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async runScheduledPass() {
    const leased = await (
      this.redis?.acquireLock(LOCK_KEY, INTERVAL_MS - 30_000) ?? Promise.resolve(true)
    ).catch(() => false);
    if (!leased) return;
    await this.releaseIdleTables().catch((err) =>
      this.logger.error(`Idle table release failed: ${err instanceof Error ? err.message : err}`),
    );
  }

  async releaseIdleTables(now = new Date()): Promise<string[]> {
    const cutoff = new Date(now.getTime() - TABLE_IDLE_MS);
    const idle = {
      status: { in: [...RELEASABLE] },
      updatedAt: { lt: cutoff },
    };
    const tables = await this.prisma.table.findMany({
      where: {
        ...idle,
        mergedIntoTableId: null, // merged tables are released with their primary
        tableSessions: { none: { startedAt: { gte: cutoff } } },
        orders: { none: { updatedAt: { gte: cutoff } } },
        serviceRequests: { none: { updatedAt: { gte: cutoff } } },
      },
      select: { id: true, section: { select: { floor: { select: { outletId: true } } } } },
      take: 500,
    });

    const releasedIds: string[] = [];
    for (const table of tables) {
      const outletId = table.section.floor.outletId;
      const ids = await this.prisma.$transaction(async (tx) => {
        // Re-check inside the transaction: staff may have touched the table since the scan.
        const { count } = await tx.table.updateMany({
          where: { id: table.id, ...idle },
          data: { status: "available" },
        });
        if (count === 0) return [];
        await tx.tableSession.updateMany({
          where: { tableId: table.id, status: "active" },
          data: { status: "closed", endedAt: now },
        });
        return [table.id, ...(await releaseMergedTables(tx, table.id, "available"))];
      });
      for (const id of ids) {
        this.ws.emitToOutlet(outletId, "table.updated", { id, outletId, status: "AVAILABLE" });
      }
      releasedIds.push(...ids);
    }
    if (releasedIds.length > 0) {
      this.logger.log(`Auto-released ${releasedIds.length} table(s) idle for 2 h`);
    }
    return releasedIds;
  }
}
