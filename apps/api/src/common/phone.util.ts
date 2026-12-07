/** Shared staff/guest phone normalization (MSG91 / India mobile). */
export function normalizeStaffPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  // Already includes country code (e.g. +9715… → 9715…)
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return digits;
}

/** Prefer E.164 with leading + for CRM / display storage. */
export function normalizePhoneE164(phone: string, defaultDial = "91"): string {
  let digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  // Domestic trunk prefix: "07499…" / "+91 07499…" are the same handset as "+917499…".
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === defaultDial.length + 11 && digits.startsWith(`${defaultDial}0`)) {
    digits = defaultDial + digits.slice(defaultDial.length + 1);
  }
  if (digits.length === 10) return `+${defaultDial}${digits}`;
  return `+${digits}`;
}

/**
 * Indian numbers must be 91 plus 10 digits starting 6–9.
 * 971 is UAE, not India, even though it starts with 91.
 */
export function invalidCustomerPhone(phone: string): string | null {
  const e164 = normalizePhoneE164(phone.trim());
  if (!e164) return "Enter a phone number";
  const digits = e164.replace(/\D/g, "");
  if (digits.startsWith("971")) {
    return digits.length >= 6 && digits.length <= 15 ? null : "Enter a valid phone number";
  }
  if (digits.startsWith("91")) {
    return /^91[6-9]\d{9}$/.test(digits) ? null : "Enter a 10-digit mobile number";
  }
  if (digits.length < 6 || digits.length > 15) return "Enter a valid phone number";
  return null;
}

/** Candidate strings that may exist in DB for the same handset. */
export function staffPhoneLookupVariants(normalized: string): string[] {
  const digits = normalized.replace(/\D/g, "");
  const variants = new Set<string>([normalized, digits]);
  if (digits.length === 12 && digits.startsWith("91")) {
    const local = digits.slice(2);
    variants.add(local);
    variants.add(`+${digits}`);
    variants.add(`+91${local}`);
    variants.add(`91 ${local}`);
  } else if (digits.length === 10) {
    variants.add(`91${digits}`);
    variants.add(`+91${digits}`);
  } else if (digits.length >= 11) {
    variants.add(`+${digits}`);
    const local = digits.slice(-10);
    variants.add(local);
  }
  return [...variants].filter((v) => v.length >= 10);
}

/** Every stored form of a customer phone (E.164, 91…, bare 10-digit) for exact `in` lookups. */
export function customerPhoneLookupVariants(phone: string): string[] {
  const e164 = normalizePhoneE164(phone.trim());
  if (!e164) return [];
  const variants = [e164, ...staffPhoneLookupVariants(e164)];
  if (e164.startsWith("+91") && e164.length === 13) {
    const local = e164.slice(3);
    variants.push(`0${local}`, `+910${local}`, `910${local}`);
  }
  return [...new Set(variants)];
}
