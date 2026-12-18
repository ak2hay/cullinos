import { Prisma } from "@prisma/client";

/**
 * Which tables replicate between a store server (edge) and the cloud, who wins a
 * conflict, and how to find each row's organization. Derived from the Prisma schema,
 * so new tenant tables replicate automatically unless denied below.
 *
 * - edge:   the store server's outlets write these (orders, bills, stock). Edge wins conflicts.
 * - cloud:  platform / billing data. Pull-only: the cloud rejects edge pushes.
 * - shared: master data edited in either place (menu, staff, customers). Last write wins.
 */
export type Ownership = "edge" | "cloud" | "shared";

export type SyncTable = {
  model: string;
  table: string;
  ownership: Ownership;
  /** SQL returning the row's organization id from $1 (row as jsonb); "" for global tables. */
  orgSql: string;
  /** Real column names: the only keys the applier will write. */
  columns: string[];
  /** Unique keys other than id, as column lists. */
  uniqueKeys: string[][];
};

type DmmfField = Prisma.DMMF.Field;
type DmmfModel = Prisma.DMMF.Model;

/** Never replicated: device-local, secrets the edge must not hold, or cloud-only products. */
const DENY = new Set([
  "Session",
  "ApiKey",
  "PhoneOtp",
  "EmailOtp",
  "ImpersonationHandoff",
  "PaymentWebhookEvent",
  "OrderIdempotencyKey",
  "SyncEvent",
  "SyncQueue",
  "SyncChange",
  "SyncCursor",
  "SyncConflict",
  "StoreServer",
  "Webhook",
  "WebhookDelivery",
  "Integration", // encrypted aggregator credentials stay in the cloud; aggregator orders flow down
  "DeviceRegistration",
  "PrintJob",
  "AnalyticsSnapshot",
  "InsightsSnapshot",
  "StoredObject",
  "TenantAccessGrant",
  "KnowledgeArticle",
  "SuperAdminSqlAudit",
  "PlatformRolePermission", // composite key, platform-only
]);
const DENY_PREFIXES = ["Platform", "Marketing", "Support", "Ai", "GuestUser", "GuestCoin", "GuestDevice", "GuestAddress", "GuestPhone", "GuestNotification", "GuestDiscover", "GuestFavorite", "GuestOutletReview", "GuestOrgMembership", "GuestBanner", "GuestPush"];

/** Tables without a tenant that every store server needs read-only. */
const GLOBAL = new Set([
  "Permission",
  "Plan",
  "PlanFeature",
  "FeatureFlag",
  "PlatformSetting",
  "PaymentMethod",
  "RoomType",
  "AttendanceShift",
]);

const CLOUD_OWNED = new Set([
  "Organization",
  "Subscription",
  "SubscriptionEntitlement",
  "UsageRecord",
  "OrganizationWallet",
  "WalletLedgerEntry",
]);

const EDGE_OWNED = new Set([
  "Order",
  "OrderItem",
  "OrderTimeline",
  "OrderDiscount",
  "OrderTaxLine",
  "KOT",
  "KOTItem",
  "Payment",
  "Invoice",
  "InvoiceItem",
  "InvoiceTaxLine",
  "CreditNote",
  "CashierShift",
  "CashMovement",
  "InventoryLot",
  "StockMovement",
  "Wastage",
  "TableSession",
  "ServiceRequest",
  "DeliveryOrder",
  "LoyaltyTransaction",
  "CouponUsage",
  "ProductionBatch",
  "AttendanceRecord",
  "AuditLog",
]);

const MAX_DEPTH = 4;

const col = (f: DmmfField) => f.dbName ?? f.name;
export const q = (ident: string) => `"${ident.replace(/"/g, '""')}"`;
export const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

function isDenied(name: string) {
  return DENY.has(name) || (!GLOBAL.has(name) && DENY_PREFIXES.some((p) => name.startsWith(p)));
}

function singleIdField(m: DmmfModel) {
  // Sync addresses rows by a text "id" column (OrganizationWallet is keyed by org and stays cloud-only).
  const ids = m.fields.filter((f) => f.isId);
  return ids.length === 1 && ids[0].type === "String" && col(ids[0]) === "id" ? ids[0] : undefined;
}

type Hop = { from: DmmfModel; field: DmmfField; to: DmmfModel };

/** Shortest single-column FK path to a model holding organizationId (required FKs preferred). */
function orgPath(m: DmmfModel, byName: Map<string, DmmfModel>, depth = 0, seen = new Set<string>()): Hop[] | null {
  if (m.name === "Organization" || m.fields.some((f) => f.name === "organizationId")) return [];
  if (depth >= MAX_DEPTH) return null;
  let best: { hops: Hop[]; optional: number } | null = null;
  for (const f of m.fields) {
    if (f.kind !== "object" || f.relationFromFields?.length !== 1 || seen.has(f.type)) continue;
    const to = byName.get(f.type);
    if (!to) continue;
    const rest = orgPath(to, byName, depth + 1, new Set([...seen, m.name]));
    if (!rest) continue;
    const hops = [{ from: m, field: f, to }, ...rest];
    const optional = hops.filter((h) => !h.field.isRequired).length;
    if (!best || hops.length < best.hops.length || (hops.length === best.hops.length && optional < best.optional)) {
      best = { hops, optional };
    }
  }
  return best?.hops ?? null;
}

function orgColumnOf(m: DmmfModel) {
  if (m.name === "Organization") return "id";
  return col(m.fields.find((f) => f.name === "organizationId")!);
}

function scalarColumn(m: DmmfModel, fieldName: string) {
  return col(m.fields.find((f) => f.name === fieldName)!);
}

function orgSqlFor(m: DmmfModel, byName: Map<string, DmmfModel>): string | null {
  if (GLOBAL.has(m.name)) return "";
  const hops = orgPath(m, byName);
  if (hops && hops.length === 0) return `SELECT $1->>${lit(orgColumnOf(m))}`;
  if (hops) {
    // t1 = first parent, matched on the child's FK value; each later hop joins the next parent.
    const first = hops[0];
    let sql = `FROM ${q(first.to.dbName ?? first.to.name)} t1`;
    for (let i = 1; i < hops.length; i++) {
      const h = hops[i];
      sql += ` JOIN ${q(h.to.dbName ?? h.to.name)} t${i + 1} ON t${i + 1}.${q(scalarColumn(h.to, h.field.relationToFields![0]))} = t${i}.${q(scalarColumn(h.from, h.field.relationFromFields![0]))}`;
    }
    const last = hops[hops.length - 1].to;
    const fk = scalarColumn(m, first.field.relationFromFields![0]);
    const pk = scalarColumn(first.to, first.field.relationToFields![0]);
    return `SELECT t${hops.length}.${q(orgColumnOf(last))} ${sql} WHERE t1.${q(pk)} = $1->>${lit(fk)}`;
  }
  // Some tables keep a bare outletId with no Prisma relation (e.g. StockLocation).
  const outlet = m.fields.find((f) => f.name === "outletId" && f.kind === "scalar");
  if (outlet) return `SELECT o."organization_id" FROM "outlets" o WHERE o."id" = $1->>${lit(col(outlet))}`;
  return null;
}

export function buildSyncTables(models: readonly DmmfModel[]): SyncTable[] {
  const byName = new Map(models.map((m) => [m.name, m]));
  const out: SyncTable[] = [];
  for (const m of models) {
    if (isDenied(m.name) || !singleIdField(m)) continue;
    const orgSql = orgSqlFor(m, byName);
    if (orgSql === null) continue; // no tenant and not global: cloud-only data
    out.push({
      model: m.name,
      table: m.dbName ?? m.name,
      ownership: GLOBAL.has(m.name) || CLOUD_OWNED.has(m.name) ? "cloud" : EDGE_OWNED.has(m.name) ? "edge" : "shared",
      orgSql,
      columns: m.fields.filter((f) => f.kind === "scalar" || f.kind === "enum").map(col),
      uniqueKeys: [
        ...m.fields.filter((f) => f.isUnique).map((f) => [col(f)]),
        ...m.uniqueFields.map((names) => names.map((n) => scalarColumn(m, n))),
      ],
    });
  }
  return out;
}

let cached: Map<string, SyncTable> | undefined;

/** Registry for the live schema, keyed by table name. */
export function syncTables(): Map<string, SyncTable> {
  cached ??= new Map(buildSyncTables(Prisma.dmmf.datamodel.models).map((t) => [t.table, t]));
  return cached;
}
