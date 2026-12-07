import { describe, expect, it } from "vitest";
import { canonicalize, classifyRisk, hashAction } from "./ai-action-hash";

describe("ai-action-hash", () => {
  it("hashes args independently of key order", () => {
    const a = hashAction("preview_create_menu_item", { name: "Tea", price: 40, category_id: "c1" });
    const b = hashAction("preview_create_menu_item", { price: 40, category_id: "c1", name: "Tea" });
    expect(a).toBe(b);
  });

  it("changes hash when args change", () => {
    const a = hashAction("preview_create_menu_item", { name: "Tea", price: 40 });
    const b = hashAction("preview_create_menu_item", { name: "Tea", price: 45 });
    expect(a).not.toBe(b);
  });

  it("canonicalizes nested objects", () => {
    expect(canonicalize({ b: 1, a: { d: 2, c: 3 } })).toEqual({ a: { c: 3, d: 2 }, b: 1 });
  });

  it("classifies risk", () => {
    expect(classifyRisk("get_menu_item")).toBe("read");
    expect(classifyRisk("preview_create_menu_item")).toBe("low");
    expect(classifyRisk("execute_update_menu_item")).toBe("medium");
  });
});
