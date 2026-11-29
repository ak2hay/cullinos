export { loadShowPhotos, saveShowPhotos, loadItemChoice, saveItemChoice } from "@cullinos/shared";
export type { RememberedChoice as StoredChoice } from "@cullinos/shared";

const ORDER_TYPE_KEY = "cullinos.pos.orderType";

export type StoredOrderType = "takeaway" | "dine_in" | "delivery";

function tableKey(outletId: string): string {
  return `cullinos.pos.tableId.${outletId}`;
}

export function loadOrderType(): StoredOrderType | null {
  try {
    const raw = localStorage.getItem(ORDER_TYPE_KEY);
    if (raw === "takeaway" || raw === "dine_in" || raw === "delivery") return raw;
    return null;
  } catch {
    return null;
  }
}

export function saveOrderType(type: StoredOrderType): void {
  try {
    localStorage.setItem(ORDER_TYPE_KEY, type);
  } catch {
    /* private mode */
  }
}

export function loadTableId(outletId: string): string | null {
  try {
    return localStorage.getItem(tableKey(outletId));
  } catch {
    return null;
  }
}

export function saveTableId(outletId: string, tableId: string | null): void {
  try {
    const key = tableKey(outletId);
    if (tableId) localStorage.setItem(key, tableId);
    else localStorage.removeItem(key);
  } catch {
    /* private mode */
  }
}
