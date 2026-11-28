/** Turn a menu image URL into something the POS document can load. */
export function resolveMenuImageUrl(
  url: string | null | undefined,
  apiOrigin: string,
): string | null {
  if (url == null) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return trimmed;
  }
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  if (trimmed.startsWith("/")) {
    const origin = apiOrigin.replace(/\/api\/v1\/?$/, "").replace(/\/$/, "");
    if (origin) return `${origin}${trimmed}`;
  }
  return null;
}
