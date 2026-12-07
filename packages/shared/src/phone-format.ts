/** Display form for a stored phone: "+91 99999 00005". Stored values vary ("9199…", "99…", "+91…"). */
export function formatPhone(raw: string | null | undefined): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  const local = digits.length === 10 ? digits : digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : null;
  if (local) return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
  return digits.length >= 11 ? `+${digits}` : raw;
}
