// Keep in step with apps/api/src/common/gstin.util.ts and phone.util.ts invalidCustomerPhone.
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Empty is allowed. Same non-empty rules as the API `invalidCustomerPhone` check. */
export function invalidOnboardPhone(phone: string): string | null {
  const trimmed = phone.trim();
  if (!trimmed) return null;
  const digits = normalizeOnboardDigits(trimmed);
  if (!digits) return 'Enter a phone number';
  if (digits.startsWith('971')) {
    return digits.length >= 6 && digits.length <= 15 ? null : 'Enter a valid phone number';
  }
  if (digits.startsWith('91')) {
    return /^91[6-9]\d{9}$/.test(digits) ? null : 'Enter a 10-digit mobile number';
  }
  if (digits.length < 6 || digits.length > 15) return 'Enter a valid phone number';
  return null;
}

/** Empty is allowed. A value must be a 15-character GSTIN. */
export function invalidGstin(value: string): string | null {
  const gstin = value.trim().toUpperCase();
  if (!gstin) return null;
  return GSTIN_PATTERN.test(gstin) ? null : 'Enter a valid GSTIN (15 characters)';
}

function normalizeOnboardDigits(phone: string, defaultDial = '91'): string {
  let digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === defaultDial.length + 11 && digits.startsWith(`${defaultDial}0`)) {
    digits = defaultDial + digits.slice(defaultDial.length + 1);
  }
  if (digits.length === 10) return `${defaultDial}${digits}`;
  return digits;
}
