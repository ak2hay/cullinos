import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Optional, UnauthorizedException } from "@nestjs/common";
import { MenuChangeNotifier, type MenuItemAvailabilityChange } from "../menu/menu-change.notifier";
import { OrderStatusNotifier } from "../orders/order-status.notifier";
import { createHash, randomBytes } from "crypto";
import type { StoreServer } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { BATCH_SIZE, decidePush, deleteSql, isPermanentDbError, pick, upsertSql, writableColumns, type WireChange } from "./sync-apply";
import { q, syncTables } from "./sync-tables";
import { cloudSyncEnabled, isEdge } from "./edge-config";

/** Cloud: highest change-log seq already pruned. */
const PRUNED_CURSOR = "cloud-pruned";

export const CHANGE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

type ChangeRow = { seq: bigint; table_name: string; row_id: string; op: WireChange["op"]; row: Record<string, unknown> | null; changed_at: Date };

export function toWire(r: ChangeRow): WireChange {
  return { seq: r.seq.toString(), table: r.table_name, rowId: r.row_id, op: r.op, row: r.row, changedAt: r.changed_at.toISOString() };
}

/** Cloud side of store-server replication: registration, push, pull, bootstrap snapshot. */
@Injectable()
export class EdgeSyncCloudService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EdgeSyncCloudService.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private prisma: PrismaService,
    @Optional() private statusNotifier?: OrderStatusNotifier,
    @Optional() private menuNotifier?: MenuChangeNotifier,
  ) {}

  onModuleInit() {
    if (!cloudSyncEnabled()) return;
    // Deletes are idempotent, so several API replicas pruning at once is harmless.
    this.timer = setInterval(
      () => void this.prune().catch((err) => this.logger.warn(`Change-log prune failed: ${err instanceof Error ? err.message : err}`)),
      24 * 60 * 60 * 1000,
    );
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ─── Admin: register / list / revoke ─────────────────────────────────────

  async register(orgId: string, body: { name?: string; outletIds?: string[] }) {
    if (isEdge()) throw new BadRequestException("Add store servers from the cloud admin, not from a store server");
    const name = body.name?.trim();
    if (!name) throw new BadRequestException("name is required");
    const outletIds = Array.isArray(body.outletIds) ? body.outletIds.filter((x) => typeof x === "string") : [];
    if (!outletIds.length) throw new BadRequestException("choose at least one outlet");
    const owned = await this.prisma.outlet.count({ where: { id: { in: outletIds }, organizationId: orgId } });
    if (owned !== outletIds.length) throw new BadRequestException("unknown outlet");
    const token = `css_${randomBytes(32).toString("base64url")}`;
    const server = await this.prisma.storeServer.create({
      data: { organizationId: orgId, name, outletIds, tokenHash: hashToken(token) },
      select: { id: true, name: true, outletIds: true, createdAt: true },
    });
    // The raw token is shown once; only its hash is stored.
    return { ...server, token };
  }

  list(orgId: string) {
    return this.prisma.storeServer.findMany({
      where: { organizationId: orgId },
      select: { id: true, name: true, outletIds: true, lastSyncAt: true, revokedAt: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });
  }

  async revoke(orgId: string, id: string) {
    const { count } = await this.prisma.storeServer.updateMany({
      where: { id, organizationId: orgId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!count) throw new NotFoundException("Store server not found");
    return { revoked: true };
  }

  // ─── Device: authenticate ────────────────────────────────────────────────

  async authenticate(token: string | undefined): Promise<StoreServer> {
    if (!token) throw new UnauthorizedException("Missing x-store-token header");
    const server = await this.prisma.storeServer.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!server || server.revokedAt) throw new UnauthorizedException("Invalid store server token");
    return server;
  }

  // ─── Device: push ────────────────────────────────────────────────────────

  /**
   * Applies changes in seq order. Rejected changes (wrong org, cloud-managed table) are
   * logged and acknowledged so they cannot block sync. A database error stops the batch;
   * the store server retries from the last acknowledged seq.
   */
  async push(server: StoreServer, changes: WireChange[]) {
    if (!Array.isArray(changes) || changes.length > BATCH_SIZE) throw new BadRequestException(`send 1-${BATCH_SIZE} changes`);
    const tables = syncTables();
    const org = server.organizationId;
    let ackedSeq: string | null = null;
    let applied = 0;
    let rejected = 0;
    let error: string | undefined;
    // Menu edits made on the store must still be mirrored to UrbanPiper, like edits made in the cloud.
    const availability: MenuItemAvailabilityChange[] = [];
    let menuChanged = false;

    for (const change of changes) {
      // Set when an order's status changed, so the store's accept/ready/cancel still reaches UrbanPiper.
      let statusChanged: Record<string, unknown> | undefined;
      try {
        await this.prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT set_config('cullinos.sync_origin', 'remote', true)`;
          const t = tables.get(change.table);
          const rowId = String(change.rowId ?? "");
          let existingOrg: string | null | undefined;
          let rowOrg: string | null = null;
          let cloudChangedAt: Date | null = null;
          let existingRow: unknown;
          if (t) {
            const existing = await tx.$queryRawUnsafe<Array<{ row: unknown }>>(
              `SELECT to_jsonb(x) AS row FROM ${q(t.table)} x WHERE x."id" = $1`,
              rowId,
            );
            existingRow = existing[0]?.row;
            if (existing.length) existingOrg = await this.orgOf(tx, t.orgSql, existing[0].row);
            if (change.op !== "DELETE" && change.row) rowOrg = await this.orgOf(tx, t.orgSql, change.row);
            const last = await tx.$queryRaw<Array<{ at: Date }>>`
              SELECT max(changed_at) AS at FROM sync_changes WHERE table_name = ${t.table} AND row_id = ${rowId}`;
            cloudChangedAt = last[0]?.at ?? null;
          }
          const decision = decidePush(t, change, { org, rowOrg, existingOrg, cloudChangedAt });
          if (decision.action === "reject") {
            rejected++;
            await this.logConflict(tx, org, change, "rejected", decision.reason);
            return;
          }
          if (decision.conflict) {
            await this.logConflict(tx, org, change, decision.action === "apply" ? "edge" : "cloud");
          }
          if (decision.action === "skip") return;
          if (change.op === "DELETE") {
            await tx.$executeRawUnsafe(deleteSql(t!), rowId);
          } else {
            const row: Record<string, unknown> = { ...change.row!, id: rowId };
            const cols = writableColumns(t!, row, true);
            await tx.$executeRawUnsafe(upsertSql(t!, cols), JSON.stringify(pick(row, cols)));
            const before = (existingRow as { status?: unknown } | undefined)?.status;
            if (t!.table === "orders" && typeof row.status === "string" && row.status !== before) statusChanged = row;
            if (t!.table === "menu_items") {
              const online = (r: unknown) => {
                const x = r as { online_available?: unknown; is_active?: unknown } | undefined;
                return x ? x.online_available !== false && x.is_active !== false : undefined;
              };
              const now = online(row)!;
              if (online(existingRow) !== now) availability.push({ id: rowId, availableOnline: now });
            }
          }
          if (isMenuTable(t!.table)) menuChanged = true;
          applied++;
        });
        ackedSeq = change.seq;
        if (statusChanged) {
          this.statusNotifier?.changed({
            organizationId: org,
            id: String(statusChanged.id),
            outletId: String(statusChanged.outlet_id),
            status: String(statusChanged.status),
            metadata: statusChanged.metadata ?? null,
          });
        }
      } catch (err) {
        const message = `${change.table} ${change.rowId}: ${err instanceof Error ? err.message : String(err)}`;
        if (isPermanentDbError(err)) {
          rejected++;
          await this.logConflict(this.prisma, org, change, "rejected", `failed: ${message}`.slice(0, 500));
          ackedSeq = change.seq;
          continue;
        }
        error = message;
        this.logger.warn(`Store server ${server.id} push stopped at seq ${change.seq}: ${error}`);
        break;
      }
    }
    this.menuNotifier?.itemsAvailabilityChanged(org, availability);
    if (menuChanged) this.menuNotifier?.menuChanged(org);
    await this.prisma.storeServer.update({ where: { id: server.id }, data: { lastSyncAt: new Date() } });
    return { ackedSeq, applied, rejected, error };
  }

  // ─── Device: pull ────────────────────────────────────────────────────────

  async pull(server: StoreServer, since: string | undefined) {
    const from = parseSeq(since);
    if (from > 0n) {
      // Changes older than the retention window are pruned: a store server that fell behind must re-bootstrap.
      const pruned = await this.prisma.syncCursor.findUnique({ where: { id: PRUNED_CURSOR } });
      if (pruned && from < pruned.pulledSeq) return { changes: [], hasMore: false, resync: true };
    }
    await this.prisma.storeServer.update({ where: { id: server.id }, data: { lastSyncAt: new Date() } });
    const globals = [...syncTables().values()].filter((t) => t.orgSql === "").map((t) => t.table);
    const rows = await this.prisma.$queryRaw<ChangeRow[]>`
      SELECT seq, table_name, row_id, op, "row", changed_at FROM sync_changes
      WHERE seq > ${from} AND (org_id = ${server.organizationId} OR (org_id IS NULL AND table_name = ANY(${globals})))
      ORDER BY seq LIMIT ${BATCH_SIZE}`;
    return { changes: rows.map(toWire), hasMore: rows.length === BATCH_SIZE };
  }

  /** Highest seq now: a bootstrapping store server pulls from here after its snapshot. */
  async cursor() {
    const r = await this.prisma.$queryRaw<Array<{ seq: bigint | null }>>`SELECT max(seq) AS seq FROM sync_changes`;
    return { seq: (r[0]?.seq ?? 0n).toString() };
  }

  // ─── Device: bootstrap snapshot ──────────────────────────────────────────

  tableList() {
    return { tables: [...syncTables().keys()] };
  }

  /** One page of a table's rows for this org, ordered by id. */
  async snapshot(server: StoreServer, table: string, after: string | undefined) {
    const t = syncTables().get(table);
    if (!t) throw new BadRequestException("table is not replicated");
    // shortcut: resolves org per row through to_jsonb, fine for a one-time bootstrap; add per-table indexes if it gets slow.
    const where = t.orgSql === "" ? "TRUE" : `(${t.orgSql.replaceAll("$1", "to_jsonb(x)")}) = $2`;
    const rows = await this.prisma.$queryRawUnsafe<Array<{ row: Record<string, unknown> }>>(
      `SELECT to_jsonb(x) AS row FROM ${q(t.table)} x WHERE x."id" > $1 AND ${where} ORDER BY x."id" LIMIT ${BATCH_SIZE}`,
      after ?? "",
      ...(t.orgSql === "" ? [] : [server.organizationId]),
    );
    return { rows: rows.map((r) => r.row), hasMore: rows.length === BATCH_SIZE };
  }

  /** Drops change-log rows older than the retention window (daily, cloud only). */
  async prune(now = new Date()) {
    const cutoff = new Date(now.getTime() - CHANGE_RETENTION_MS);
    const top = await this.prisma.syncChange.aggregate({ where: { changedAt: { lt: cutoff } }, _max: { seq: true } });
    const maxSeq = top._max.seq;
    if (maxSeq == null) return { count: 0 };
    // Record the watermark first, so a pull racing the delete is told to re-bootstrap.
    await this.prisma.syncCursor.upsert({
      where: { id: PRUNED_CURSOR },
      create: { id: PRUNED_CURSOR, pulledSeq: maxSeq },
      update: { pulledSeq: maxSeq },
    });
    return this.prisma.syncChange.deleteMany({ where: { seq: { lte: maxSeq } } });
  }

  // ─── helpers ─────────────────────────────────────────────────────────────

  private async orgOf(tx: Pick<PrismaService, "$queryRawUnsafe">, orgSql: string, row: unknown): Promise<string | null> {
    if (orgSql === "") return null;
    // The trigger passes $1 as jsonb; a bound parameter arrives as text, so cast it.
    const r = await tx.$queryRawUnsafe<Array<Record<string, string | null>>>(orgSql.replaceAll("$1", "$1::jsonb"), JSON.stringify(row));
    const first = r[0];
    return first ? (Object.values(first)[0] ?? null) : null;
  }

  private async logConflict(
    tx: Pick<PrismaService, "syncConflict">,
    org: string,
    change: WireChange,
    winner: "edge" | "cloud" | "rejected",
    reason?: string,
  ) {
    await tx.syncConflict.create({
      data: {
        orgId: org,
        tableName: String(change.table).slice(0, 100),
        rowId: String(change.rowId).slice(0, 100),
        winner: reason ? `${winner}: ${reason}` : winner,
        lostRow: winner === "edge" ? undefined : (change.row as object | null) ?? undefined,
      },
    });
  }
}

/** Tables whose change means the aggregator catalogue must be re-pushed. */
export function isMenuTable(table: string): boolean {
  return /^(menu_|modifier|combo|outlet_menu_prices$)/.test(table);
}

export function parseSeq(value: string | undefined): bigint {
  if (value === undefined || value === "") return 0n;
  if (!/^\d{1,19}$/.test(value)) throw new BadRequestException("invalid seq");
  return BigInt(value);
}
