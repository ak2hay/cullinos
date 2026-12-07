import { describe, expect, it } from 'vitest';
import { formatPhone } from './phone-format';

describe('formatPhone', () => {
  it('shows Indian numbers the same whatever was stored', () => {
    for (const v of ['9999900005', '919999900005', '+91 99999-00005']) expect(formatPhone(v)).toBe('+91 99999 00005');
  });
  it('keeps other countries and odd values readable', () => {
    expect(formatPhone('971501234567')).toBe('+971501234567');
    expect(formatPhone('1234')).toBe('1234');
    expect(formatPhone(null)).toBe('');
  });
});
