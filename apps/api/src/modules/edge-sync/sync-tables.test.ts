import { describe, expect, it } from "vitest";
import { syncTables } from "./sync-tables";
import { createTriggerSql } from "./edge-sync-triggers.service";

describe("sync table registry", () => {
  const t = syncTables();

  it("never replicates secrets or device-local tables", () => {
    for (const table of ["sessions", "api_keys", "integrations", "phone_otps", "store_servers", "sync_changes"]) {
      expect(t.has(table), table).toBe(false);
    }
    expect([...t.values()].some((x) => /^(Platform|Marketing|Ai)[A-Z]/.test(x.model) && x.ownership !== "cloud")).toBe(false);
  });

  it("classifies ownership", () => {
    expect(t.get("orders")?.ownership).toBe("edge");
    expect(t.get("invoices")?.ownership).toBe("edge");
    expect(t.get("menu_items")?.ownership).toBe("shared");
    expect(t.get("users")?.ownership).toBe("shared");
    expect(t.get("subscriptions")?.ownership).toBe("cloud");
    expect(t.get("permissions")?.ownership).toBe("cloud");
  });

  it("resolves each row's organization directly, via parents, or via outlet", () => {
    expect(t.get("orders")?.orgSql).toBe(`SELECT $1->>'organization_id'`);
    expect(t.get("kot_items")?.orgSql).toBe(
      `SELECT t2."organization_id" FROM "kots" t1 JOIN "orders" t2 ON t2."id" = t1."order_id" WHERE t1."id" = $1->>'kot_id'`,
    );
    expect(t.get("stock_locations")?.orgSql).toContain(`FROM "outlets" o`);
    expect(t.get("permissions")?.orgSql).toBe("");
  });

  it("lists only real columns, not relation fields", () => {
    const cols = t.get("orders")!.columns;
    expect(cols).toContain("organization_id");
    expect(cols).not.toContain("items");
  });

  it("builds a trigger statement with quoted args", () => {
    const sql = createTriggerSql(t.get("kot_items")!, true);
    expect(sql).toContain(`ON "kot_items"`);
    expect(sql).toContain(`$1->>''kot_id'''`);
    expect(sql.endsWith(`, 'edge')`)).toBe(true);
  });
});
