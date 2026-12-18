import { describe, expect, it } from "vitest";
import { decidePull, decidePush, dropDuplicateKeysSql, isPermanentDbError, upsertSql, writableColumns } from "./sync-apply";
import { syncTables } from "./sync-tables";

const t = syncTables();
const ctx = { org: "org1", rowOrg: "org1", existingOrg: "org1" as string | undefined, cloudChangedAt: null as Date | null };
const upd = { op: "UPDATE" as const, changedAt: "2026-12-17T10:00:00Z" };

describe("decidePush (tenant trust boundary)", () => {
  it("rejects rows of another org, moved rows and cloud-managed tables", () => {
    expect(decidePush(t.get("orders"), upd, { ...ctx, existingOrg: "org2" }).action).toBe("reject");
    expect(decidePush(t.get("orders"), upd, { ...ctx, rowOrg: "org2" }).action).toBe("reject");
    expect(decidePush(t.get("subscriptions"), upd, ctx).action).toBe("reject");
    expect(decidePush(undefined, upd, ctx).action).toBe("reject");
  });

  it("edge wins on its own tables, cloud wins newer shared edits", () => {
    const newer = { ...ctx, cloudChangedAt: new Date("2026-12-17T11:00:00Z") };
    expect(decidePush(t.get("orders"), upd, newer)).toEqual({ action: "apply", conflict: true });
    expect(decidePush(t.get("menu_items"), upd, newer).action).toBe("skip");
    expect(decidePush(t.get("menu_items"), upd, ctx)).toEqual({ action: "apply", conflict: false });
  });

  it("never takes platform privileges from a store server", () => {
    const cols = writableColumns(t.get("users")!, { id: "u", is_super_admin: true, platform_role: "x", name: "A", bogus: 1 }, true);
    expect(cols).toEqual(["id", "name"]);
    expect(upsertSql(t.get("users")!, cols)).toContain(`ON CONFLICT ("id") DO UPDATE SET "name" = EXCLUDED."name"`);
  });
});

describe("decidePull (store server side)", () => {
  const at = "2026-12-17T10:00:00Z";
  const later = new Date("2026-12-17T11:00:00Z");
  const earlier = new Date("2026-12-17T09:00:00Z");

  it("applies when nothing local is waiting to push", () => {
    expect(decidePull(t.get("orders"), { changedAt: at }, null)).toEqual({ action: "apply", conflict: false });
  });

  it("keeps the store's own orders, takes the cloud's plan data, latest edit for shared", () => {
    expect(decidePull(t.get("orders"), { changedAt: at }, earlier).action).toBe("skip");
    expect(decidePull(t.get("subscriptions"), { changedAt: at }, later).action).toBe("apply");
    expect(decidePull(t.get("menu_items"), { changedAt: at }, later).action).toBe("skip");
    expect(decidePull(t.get("menu_items"), { changedAt: at }, earlier).action).toBe("apply");
    expect(decidePull(undefined, { changedAt: at }, null).action).toBe("skip");
  });
});

describe("helpers", () => {
  it("treats only data errors as permanent", () => {
    expect(isPermanentDbError({ code: "P2010", meta: { code: "23505" } })).toBe(true);
    expect(isPermanentDbError({ code: "P2010", meta: { code: "22P02" } })).toBe(true);
    expect(isPermanentDbError({ code: "P1001" })).toBe(false);
    expect(isPermanentDbError(new Error("fetch failed"))).toBe(false);
  });

  it("drops local global rows that hold the cloud row's unique key", () => {
    expect(dropDuplicateKeysSql(t.get("permissions")!)).toEqual([
      `DELETE FROM "permissions" x USING jsonb_populate_record(NULL::"permissions", $1::jsonb) r WHERE x."id" <> r."id" AND x."module" = r."module" AND x."action" = r."action"`,
    ]);
  });
});
