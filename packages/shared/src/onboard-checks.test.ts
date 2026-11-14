import { describe, expect, it } from 'vitest';
import { invalidGstin, invalidOnboardPhone } from './onboard-checks';

describe('onboard checks', () => {
  it('allows a blank phone and rejects a bad Indian mobile', () => {
    expect(invalidOnboardPhone('  ')).toBeNull();
    expect(invalidOnboardPhone('9876543210')).toBeNull();
    expect(invalidOnboardPhone('+91 98765 43210')).toBeNull();
    expect(invalidOnboardPhone('12345')).toBe('Enter a valid phone number');
    expect(invalidOnboardPhone('1234567890')).toBe('Enter a 10-digit mobile number');
    expect(invalidOnboardPhone('+971501234567')).toBeNull();
  });

  it('allows a blank GSTIN and checks the 15-character pattern', () => {
    expect(invalidGstin('')).toBeNull();
    expect(invalidGstin('27aaaaa0000a1z5')).toBeNull();
    expect(invalidGstin('27AAAAA0000A1Z')).toBe('Enter a valid GSTIN (15 characters)');
    expect(invalidGstin('NOT-A-GSTIN')).toBe('Enter a valid GSTIN (15 characters)');
  });
});
