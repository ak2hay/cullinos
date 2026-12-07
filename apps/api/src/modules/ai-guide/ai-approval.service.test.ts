import { describe, expect, it } from "vitest";
import { hashAction } from "./ai-action-hash";

describe("ai approval binding", () => {
  it("rejects when arguments diverge from stored hash", () => {
    const tool = "execute_create_menu_item";
    const approved = { name: "Paneer Tikka", category_id: "c1", price: 249 };
    const hash = hashAction(tool, approved);
    const tampered = { ...approved, price: 1 };
    expect(hashAction(tool, tampered)).not.toBe(hash);
  });

  it("keeps execute tool name distinct from preview", () => {
    const previewHash = hashAction("preview_create_menu_item", { name: "X", price: 1 });
    const executeHash = hashAction("execute_create_menu_item", { name: "X", price: 1 });
    expect(previewHash).not.toBe(executeHash);
  });
});
