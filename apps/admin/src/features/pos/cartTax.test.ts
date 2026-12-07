import { describe, expect, it } from 'vitest';
import { cartTax } from './cartTax';

const gst5 = [
  { name: 'CGST', rate: 2.5, type: 'CGST' },
  { name: 'SGST', rate: 2.5, type: 'SGST' },
];
const line = (menuItemId: string, unitPrice: number, quantity = 1) => ({
  lineId: menuItemId,
  menuItemId,
  name: menuItemId,
  unitPrice,
  quantity,
});

describe('cartTax', () => {
  it('adds exclusive GST on top', () => {
    expect(cartTax([line('a', 10000, 2)], [{ id: 'a', taxRates: gst5 }])).toEqual({
      totalPaise: 21000,
      addedTaxPaise: 1000,
      includedTaxPaise: 0,
    });
  });
  it('keeps inclusive GST inside the price and leaves untaxed items alone', () => {
    const r = cartTax([line('a', 10500), line('b', 5000)], [{ id: 'a', taxRates: gst5, taxInclusive: true }]);
    expect(r.totalPaise).toBe(15500);
    expect(r.addedTaxPaise).toBe(0);
    expect(r.includedTaxPaise).toBe(500);
  });
});
