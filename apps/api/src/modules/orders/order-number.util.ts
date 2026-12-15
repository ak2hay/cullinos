import { Prisma } from "@prisma/client";

export const ORDER_NUMBER_MAX_ATTEMPTS = 6;

/**
 * Next per-outlet order number. `count` alone collides after deletions and under
 * concurrency, so take the higher of count and the latest numeric number, then skip
 * ahead by `attempt` on retries.
 */
export function nextOrderNumberCandidate(
  count: number,
  latestOrderNumber: string | null | undefined,
  attempt: number,
): string {
  const latest = Number.parseInt(latestOrderNumber ?? "", 10);
  const base = Math.max(count, Number.isFinite(latest) ? latest : 0);
  return String(base + 1 + attempt).padStart(4, "0");
}

/** Business day rolls over at 5am local time. */
const DAY_START_HOUR = 5;

/** Business day ("YYYY-MM-DD") of `now` in `timeZone`, where a day runs 5am to 5am. */
export function pickupBusinessDay(now: Date, timeZone: string): string {
  const shifted = new Date(now.getTime() - DAY_START_HOUR * 3600_000);
  // en-CA formats as YYYY-MM-DD
  return shifted.toLocaleDateString("en-CA", { timeZone });
}

/** Next daily pickup token: highest numeric token today + 1 (+ attempt on retries), padded to 3 digits. */
export function nextPickupToken(todaysTokens: (string | null)[], attempt: number): string {
  const max = todaysTokens.reduce((m, t) => {
    const n = Number.parseInt(t ?? "", 10);
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return String(max + 1 + attempt).padStart(3, "0");
}

/** Unique violation on (outlet, orderNumber) or (outlet, pickupCode) — safe to retry. */
export function isOrderNumberCollision(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") {
    return false;
  }
  const target = JSON.stringify(err.meta?.target ?? "").toLowerCase();
  if (target.includes("idempotency")) return false;
  return (
    target === '""' ||
    target.includes("order_number") ||
    target.includes("ordernumber") ||
    target.includes("pickup_code") ||
    target.includes("pickupcode")
  );
}
