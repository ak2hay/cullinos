import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional, ServiceUnavailableException } from "@nestjs/common";
import { mapOrderToClient } from "../../common/order-items.util";
import { WebsocketGateway } from "../../websocket/websocket.gateway";
import {
  isOrderNumberCollision,
  nextOrderNumberCandidate,
  nextPickupToken,
  numberedOrdersWhere,
  ORDER_NUMBER_MAX_ATTEMPTS,
  pickupBusinessDay,
  PROVISIONAL_PREFIX,
} from "../orders/order-number.util";
import { ORDER_CLIENT_INCLUDE } from "../orders/orders.service";
import { PrismaService } from "../../prisma/prisma.service";
import { edgeConfig, isEdge, type EdgeConfig } from "./edge-config";
import { BATCH_SIZE, decidePull, deleteSql, dropDuplicateKeysSql, isPermanentDbError, pick, upsertSql, writableColumns, type WireChange } from "./sync-apply";
import { syncTables, type SyncTable } from "./sync-tables";

const CURSOR_ID = "edge";
const HTTP_TIMEOUT_MS = 60_000;
/** Pushed local changes are kept this long for troubleshooting, then pruned. */
const LOCAL_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export function intervalFromEnv(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

type Tx = Parameters<Parameters<PrismaService["$transaction"]>[0]>[0];

/**
 * Store server side of replication. Every 15 min (EDGE_SYNC_INTERVAL_MS) it pushes local
 * changes to the cloud and pulls cloud changes; every 30 s (EDGE_PULL_INTERVAL_MS) it pulls
 * only, so QR and aggregator orders reach the restaurant quickly while online.
 */
@Injectable()
export class EdgeSyncEdgeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EdgeSyncEdgeService.name);
  private timers: Array<ReturnType<typeof setInterval>> = [];
  private running: Promise<unknown> | null = null;
  private cfg?: EdgeConfig;

  constructor(
    private prisma: PrismaService,
    @Optional() private ws?: WebsocketGateway,
  ) {}

  onModuleInit() {
    if (!isEdge()) return;
    this.cfg = edgeConfig();
    const full = intervalFromEnv(process.env.EDGE_SYNC_INTERVAL_MS, 15 * 60_000);
    const pull = intervalFromEnv(process.env.EDGE_PULL_INTERVAL_MS, 30_000);
    if (full) this.timers.push(setInterval(() => void this.runQuietly("full"), full));
    if (pull) this.timers.push(setInterval(() => void this.runQuietly("pull"), pull));
    setTimeout(() => void this.runQuietly("full"), 5_000).unref?.();
  }

  onModuleDestroy() {
    this.timers.forEach(clearInterval);
  }

  /** Push then pull (bootstrapping first if needed). Overlapping calls share one run. */
  syncNow(mode: "full" | "pull" = "full") {
    if (!this.cfg) throw new ServiceUnavailableException("This server is not a store server");
    this.running ??= this.run(mode).finally(() => (this.running = null));
    return this.running;
  }

  private async runQuietly(mode: "full" | "pull") {
    await this.syncNow(mode).catch((err) => this.logger.warn(`Sync failed: ${err instanceof Error ? err.message : err}`));
  }

  private async run(mode: "full" | "pull") {
    const cursor = await this.cursor();
    try {
      if (!cursor.lastSyncAt) await this.bootstrap();
      const pushed = mode === "full" ? await this.push() : 0;
      const pulled = await this.pull();
      await this.prisma.syncCursor.update({ where: { id: CURSOR_ID }, data: { lastSyncAt: new Date(), lastError: null } });
      if (mode === "full") await this.pruneLocal();
      return { pushed, pulled };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.prisma.syncCursor.update({ where: { id: CURSOR_ID }, data: { lastError: message.slice(0, 1000) } });
      throw err;
    }
  }

  // ─── bootstrap ───────────────────────────────────────────────────────────

  /** First run (or after a long outage): copy the whole organization from the cloud. */
  async bootstrap() {
    const { seq } = await this.call<{ seq: string }>("GET", "/edge-sync/cursor");
    const { tables } = await this.call<{ tables: string[] }>("GET", "/edge-sync/snapshot");
    const known = syncTables();
    let rows = 0;
    for (const table of tables) {
      const t = known.get(table);
      if (!t) continue;
      let after = "";
      for (;;) {
        const page = await this.call<{ rows: Record<string, unknown>[]; hasMore: boolean }>(
          "GET",
          `/edge-sync/snapshot?table=${encodeURIComponent(table)}&after=${encodeURIComponent(after)}`,
        );
        await this.prisma.$transaction(
          async (tx) => {
            await this.asReplica(tx);
            for (const [i, row] of page.rows.entries()) {
              const id = String(row.id);
              await this.applyRow(tx, t, { seq: "0", table, rowId: id, op: "INSERT", row, changedAt: "" }, i);
            }
          },
          { timeout: 120_000 },
        );
        rows += page.rows.length;
        if (!page.hasMore || !page.rows.length) break;
        after = String(page.rows[page.rows.length - 1].id);
      }
    }
    await this.prisma.syncCursor.update({ where: { id: CURSOR_ID }, data: { pulledSeq: BigInt(seq), lastSyncAt: new Date() } });
    this.logger.log(`Bootstrap copied ${rows} rows from the cloud`);
    return rows;
  }

  // ─── push ────────────────────────────────────────────────────────────────

  async push(): Promise<number> {
    let total = 0;
    for (;;) {
      const cursor = await this.cursor();
      const rows = await this.prisma.syncChange.findMany({
        where: { seq: { gt: cursor.pushedSeq } },
        orderBy: { seq: "asc" },
        take: BATCH_SIZE,
      });
      if (!rows.length) return total;
      const changes: WireChange[] = rows.map((r) => ({
        seq: r.seq.toString(),
        table: r.tableName,
        rowId: r.rowId,
        op: r.op as WireChange["op"],
        row: r.row as Record<string, unknown> | null,
        changedAt: r.changedAt.toISOString(),
      }));
      const res = await this.call<{ ackedSeq: string | null; applied: number; rejected: number; error?: string }>(
        "POST",
        "/edge-sync/push",
        { changes },
      );
      if (res.ackedSeq) {
        await this.prisma.syncCursor.update({ where: { id: CURSOR_ID }, data: { pushedSeq: BigInt(res.ackedSeq) } });
        total += res.applied + res.rejected;
      }
      if (res.error) throw new Error(`Cloud stopped the push: ${res.error}`);
      if (rows.length < BATCH_SIZE) return total;
    }
  }

  // ─── pull ────────────────────────────────────────────────────────────────

  async pull(): Promise<number> {
    const touchedOrders = new Set<string>();
    try {
      return await this.pullPages(syncTables(), touchedOrders);
    } finally {
      // Runs even if a later page failed: earlier pages are committed and POS/KDS must see them.
      await this.renumberProvisional(touchedOrders);
      await this.announce(touchedOrders);
    }
  }

  private async pullPages(tables: Map<string, SyncTable>, touchedOrders: Set<string>): Promise<number> {
    let total = 0;
    for (;;) {
      const cursor = await this.cursor();
      const res = await this.call<{ changes: WireChange[]; hasMore: boolean; resync?: boolean }>(
        "GET",
        `/edge-sync/pull?since=${cursor.pulledSeq.toString()}`,
      );
      if (res.resync) {
        this.logger.warn("Offline longer than the cloud keeps changes: copying everything again");
        await this.push(); // the copy overwrites rows, so local changes must reach the cloud first
        await this.bootstrap();
        continue;
      }
      if (!res.changes.length) return total;
      await this.prisma.$transaction(
        async (tx) => {
          await this.asReplica(tx);
          for (const [i, change] of res.changes.entries()) {
            await this.applyPulled(tx, tables.get(change.table), change, cursor.pushedSeq, i);
          }
          await tx.syncCursor.update({
            where: { id: CURSOR_ID },
            data: { pulledSeq: BigInt(res.changes[res.changes.length - 1].seq) },
          });
        },
        { timeout: 120_000 },
      );
      for (const c of res.changes) {
        if (c.table === "orders" && c.op !== "DELETE") touchedOrders.add(c.rowId);
        else if (typeof c.row?.order_id === "string") touchedOrders.add(c.row.order_id);
      }
      total += res.changes.length;
      if (!res.hasMore) return total;
    }
  }

  private async applyPulled(tx: Tx, t: SyncTable | undefined, change: WireChange, pushedSeq: bigint, i: number) {
    const local = await tx.syncChange.aggregate({
      where: { tableName: change.table, rowId: change.rowId, seq: { gt: pushedSeq } },
      _max: { changedAt: true },
    });
    const decision = decidePull(t, change, local._max.changedAt);
    if (decision.conflict) {
      await tx.syncConflict.create({
        data: {
          orgId: this.cfg!.orgId,
          tableName: change.table,
          rowId: change.rowId,
          winner: decision.action === "apply" ? "cloud" : "edge",
          lostRow: decision.action === "skip" ? ((change.row as object | null) ?? undefined) : undefined,
        },
      });
    }
    if (decision.action === "skip" || !t) return;
    await this.applyRow(tx, t, change, i);
  }

  /** A savepoint per row: one bad row is logged and skipped without losing the batch. */
  private async applyRow(tx: Tx, t: SyncTable, change: WireChange, i: number) {
    await tx.$executeRawUnsafe(`SAVEPOINT c${i}`);
    try {
      if (change.op === "DELETE") {
        await tx.$executeRawUnsafe(deleteSql(t), change.rowId);
      } else {
        await this.upsertFromCloud(tx, t, { ...change.row!, id: change.rowId });
      }
      await tx.$executeRawUnsafe(`RELEASE SAVEPOINT c${i}`);
    } catch (err) {
      if (!isPermanentDbError(err)) throw err;
      await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT c${i}`);
      await tx.syncConflict.create({
        data: {
          orgId: this.cfg!.orgId,
          tableName: change.table,
          rowId: change.rowId,
          winner: `failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500),
          lostRow: (change.row as object | null) ?? undefined,
        },
      });
    }
  }

  // ─── numbering & live updates ────────────────────────────────────────────

  /**
   * Orders the cloud took for this store's outlets (QR, aggregators) arrive with a provisional
   * number. Give them the next number in this store's series; the change syncs back.
   */
  async renumberProvisional(touched?: Set<string>) {
    const pending = await this.prisma.order.findMany({
      where: { orderNumber: { startsWith: PROVISIONAL_PREFIX } },
      select: { id: true, outletId: true, outlet: { select: { organization: { select: { timezone: true } } } } },
      orderBy: { createdAt: "asc" },
    });
    for (const order of pending) {
      const pickupDay = pickupBusinessDay(new Date(), order.outlet?.organization?.timezone || "Asia/Kolkata");
      for (let attempt = 0; ; attempt++) {
        const [count, latest, today] = await Promise.all([
          this.prisma.order.count({ where: numberedOrdersWhere(order.outletId) }),
          this.prisma.order.findFirst({
            where: numberedOrdersWhere(order.outletId),
            orderBy: { createdAt: "desc" },
            select: { orderNumber: true },
          }),
          this.prisma.order.findMany({ where: { outletId: order.outletId, pickupDay }, select: { pickupCode: true } }),
        ]);
        try {
          await this.prisma.order.update({
            where: { id: order.id },
            data: {
              orderNumber: nextOrderNumberCandidate(count, latest?.orderNumber, attempt),
              pickupCode: nextPickupToken(today.map((o) => o.pickupCode), attempt),
              pickupDay,
            },
          });
          touched?.add(order.id);
          break;
        } catch (err) {
          if (attempt + 1 >= ORDER_NUMBER_MAX_ATTEMPTS || !isOrderNumberCollision(err)) throw err;
        }
      }
    }
    return pending.length;
  }

  /** Rows written by sync bypass the order services, so tell POS/KDS screens to refresh. */
  private async announce(orderIds: Set<string>) {
    if (!this.ws || !orderIds.size) return;
    const orders = await this.prisma.order.findMany({ where: { id: { in: [...orderIds] } }, include: ORDER_CLIENT_INCLUDE });
    for (const order of orders) this.ws.emitToOutlet(order.outletId, "order.updated", mapOrderToClient(order));
  }

  // ─── status ──────────────────────────────────────────────────────────────

  async status() {
    const cursor = await this.cursor();
    const [pending, conflicts] = await Promise.all([
      this.prisma.syncChange.count({ where: { seq: { gt: cursor.pushedSeq } } }),
      this.prisma.syncConflict.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
    ]);
    return {
      storeServer: true,
      lastSyncAt: cursor.lastSyncAt,
      lastError: cursor.lastError,
      pendingChanges: pending,
      syncing: this.running !== null,
      conflicts,
    };
  }

  // ─── helpers ─────────────────────────────────────────────────────────────

  private async upsertFromCloud(tx: Tx, t: SyncTable, row: Record<string, unknown>) {
    const cols = writableColumns(t, row, false);
    const json = JSON.stringify(pick(row, cols));
    if (t.orgSql === "") for (const sql of dropDuplicateKeysSql(t)) await tx.$executeRawUnsafe(sql, json);
    await tx.$executeRawUnsafe(upsertSql(t, cols), json);
  }

  /** Cloud rows are applied with triggers and FK checks off: no echo, and any arrival order works. */
  private async asReplica(tx: Tx) {
    await tx.$executeRawUnsafe("SET LOCAL session_replication_role = replica");
  }

  private async cursor() {
    return this.prisma.syncCursor.upsert({ where: { id: CURSOR_ID }, create: { id: CURSOR_ID }, update: {} });
  }

  private async pruneLocal() {
    const cursor = await this.cursor();
    await this.prisma.syncChange.deleteMany({
      where: { seq: { lte: cursor.pushedSeq }, changedAt: { lt: new Date(Date.now() - LOCAL_RETENTION_MS) } },
    });
  }

  private async call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.cfg!.cloudUrl}/api/v1${path}`, {
      method,
      headers: { "x-store-token": this.cfg!.token, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Cloud ${method} ${path.split("?")[0]} failed: HTTP ${res.status}`);
    return (await res.json()) as T;
  }
}
