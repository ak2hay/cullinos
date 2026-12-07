import { calculateMixedGst, type TaxLineInput } from '@cullinos/tax-engine';
import type { CartLine } from './cartStore';

type TaxedItem = { id: string; taxInclusive?: boolean; taxRates?: TaxLineInput[] };

/** GST for the cart, from the same engine and per-item groups the API bills with. Paise. */
export function cartTax(lines: CartLine[], items: TaxedItem[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const gross = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const result = calculateMixedGst(
    lines.map((l) => {
      const item = byId.get(l.menuItemId);
      return {
        amountPaise: l.unitPrice * l.quantity,
        rates: item?.taxRates ?? [],
        isInclusive: item?.taxInclusive ?? false,
      };
    }),
  );
  const total = Math.round(result.total * 100);
  const tax = Math.round(result.taxTotal * 100);
  // Exclusive GST is added on top; inclusive GST is already inside the item prices.
  return { totalPaise: total, addedTaxPaise: total - gross, includedTaxPaise: tax - (total - gross) };
}
