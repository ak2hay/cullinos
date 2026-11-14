const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Empty is allowed. A value must be a 15-character GSTIN. Keep in step with packages/shared onboard-checks. */
export function invalidGstin(value: string): string | null {
  const gstin = value.trim().toUpperCase();
  if (!gstin) return null;
  return GSTIN_PATTERN.test(gstin) ? null : "Enter a valid GSTIN (15 characters)";
}
