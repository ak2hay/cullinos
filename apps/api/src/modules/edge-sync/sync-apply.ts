import { q, type SyncTable } from "./sync-tables";

/** One change as it travels between store server and cloud. seq is a string (bigint). */
export type WireChange = {
  seq: string;
  table: string;
  rowId: string;
  op: "INSERT" | "UPDATE" | "DELETE";
  row: Record<string, unknown> | null;
  changedAt: string;
};

export const BATCH_SIZE = 500;

/** Columns the cloud never takes from a store server: platform privileges. */
const PROTECTED_COLUMNS: Record<string, string[]> = {
  users: ["is_super_admin", "platform_role"],
};

/** Columns of `row` that may be written: known to the schema, minus protected ones on push. */
export function writableColumns(t: SyncTable, row: Record<string, unknown>, fromEdge: boolean): string[] {
  const blocked = fromEdge ? (PROTECTED_COLUMNS[t.table] ?? []) : [];
  return Object.keys(row).filter((k) => t.columns.includes(k) && !blocked.includes(k));
}

/** Idempotent upsert by id. Missing columns keep their current value (or the DB default on insert). */
export function upsertSql(t: SyncTable, cols: string[]): string {
  if (!cols.includes("id")) throw new Error(`${t.table}: change has no id`);
  const list = cols.map(q).join(", ");
  const updates = cols.filter((c) => c !== "id").map((c) => `${q(c)} = EXCLUDED.${q(c)}`);
  const onConflict = updates.length ? `DO UPDATE SET ${updates.join(", ")}` : "DO NOTHING";
  return `INSERT INTO ${q(t.table)} (${list}) SELECT ${list} FROM jsonb_populate_record(NULL::${q(t.table)}, $1::jsonb) ON CONFLICT ("id") ${onConflict}`;
}

/**
 * Global reference rows (permissions, plans) are seeded by migrations on both sides with
 * different ids. Before taking the cloud's row, drop a local row holding the same unique key.
 */
export function dropDuplicateKeysSql(t: SyncTable): string[] {
  return t.uniqueKeys.map((key) => {
    const match = key.map((c) => `x.${q(c)} = r.${q(c)}`).join(" AND ");
    return `DELETE FROM ${q(t.table)} x USING jsonb_populate_record(NULL::${q(t.table)}, $1::jsonb) r WHERE x."id" <> r."id" AND ${match}`;
  });
}

export function deleteSql(t: SyncTable): string {
  return `DELETE FROM ${q(t.table)} WHERE "id" = $1`;
}

export function pick(row: Record<string, unknown>, cols: string[]): Record<string, unknown> {
  return Object.fromEntries(cols.map((c) => [c, row[c]]));
}

export type PushDecision =
  | { action: "apply"; conflict: boolean }
  | { action: "skip"; conflict: boolean; reason: string }
  | { action: "reject"; reason: string };

/**
 * Cloud side: may this store-server change be applied? This is the tenant trust boundary.
 * rowOrg: org the incoming row resolves to in the cloud (parents looked up in the cloud DB).
 * existingOrg: org of the row already in the cloud (undefined = no such row).
 * cloudChangedAt: last cloud-side edit of this row, if any.
 */
export function decidePush(
  t: SyncTable | undefined,
  change: Pick<WireChange, "op" | "changedAt">,
  ctx: { org: string; rowOrg: string | null; existingOrg: string | null | undefined; cloudChangedAt: Date | null },
): PushDecision {
  if (!t) return { action: "reject", reason: "table is not replicated" };
  if (t.ownership === "cloud") return { action: "reject", reason: "table is managed in the cloud" };
  if (ctx.existingOrg !== undefined && ctx.existingOrg !== ctx.org) {
    return { action: "reject", reason: "row belongs to another organization" };
  }
  if (change.op === "DELETE") {
    if (ctx.existingOrg === undefined) return { action: "skip", conflict: false, reason: "already deleted" };
  } else if (ctx.rowOrg !== ctx.org) {
    return { action: "reject", reason: "row does not belong to this organization" };
  }
  const cloudNewer = ctx.cloudChangedAt !== null && ctx.cloudChangedAt.getTime() > Date.parse(change.changedAt);
  if (!cloudNewer) return { action: "apply", conflict: false };
  if (t.ownership === "edge") return { action: "apply", conflict: true };
  return { action: "skip", conflict: true, reason: "edited more recently in the cloud" };
}

export type PullDecision = { action: "apply" | "skip"; conflict: boolean };

/**
 * Store-server side: apply a cloud change? localUnpushedAt is the latest local edit of the
 * same row not yet pushed (null if none). Cloud-managed tables always take the cloud's copy;
 * the store server keeps its own orders and bills; shared rows go to the latest edit.
 */
export function decidePull(t: SyncTable | undefined, change: Pick<WireChange, "changedAt">, localUnpushedAt: Date | null): PullDecision {
  if (!t) return { action: "skip", conflict: false };
  if (localUnpushedAt === null) return { action: "apply", conflict: false };
  if (t.ownership === "cloud") return { action: "apply", conflict: true };
  if (t.ownership === "edge") return { action: "skip", conflict: true };
  return localUnpushedAt.getTime() > Date.parse(change.changedAt)
    ? { action: "skip", conflict: true }
    : { action: "apply", conflict: true };
}

/**
 * A data error (bad value, constraint violation) will fail on every retry, so it is logged
 * and skipped instead of blocking sync. Anything else (connection, timeout) is retried.
 */
export function isPermanentDbError(err: unknown): boolean {
  const meta = (err as { meta?: { code?: unknown } } | null)?.meta;
  const code = typeof meta?.code === "string" ? meta.code : (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^(22|23)[0-9A-Z]{3}$/.test(code);
}
