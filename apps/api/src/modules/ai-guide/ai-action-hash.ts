import { createHash } from "crypto";

/** Stable JSON for hashing: sorted object keys, no undefined. */
export function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(canonicalize);
  const obj = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) {
    if (obj[key] === undefined) continue;
    out[key] = canonicalize(obj[key]);
  }
  return out;
}

export function hashAction(toolName: string, args: unknown): string {
  const payload = JSON.stringify({ toolName, args: canonicalize(args) });
  return createHash("sha256").update(payload).digest("hex");
}

export function classifyRisk(toolName: string): "read" | "low" | "medium" | "high" | "restricted" {
  if (toolName.startsWith("execute_update_") || toolName.includes("cancel") || toolName.includes("delete")) {
    return "medium";
  }
  if (toolName.startsWith("execute_") || toolName.startsWith("preview_")) {
    return toolName.includes("update") || toolName.includes("price") ? "medium" : "low";
  }
  if (toolName.startsWith("get_") || toolName.startsWith("search_") || toolName.startsWith("list_")) {
    return "read";
  }
  return "low";
}
