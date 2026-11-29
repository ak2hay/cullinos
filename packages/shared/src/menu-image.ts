/** Turn a menu image URL into something a POS document can load. */
export function resolveMenuImageUrl(
  url: string | null | undefined,
  apiOrigin: string,
): string | null {
  if (url == null) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) {
    const origin = apiOrigin.replace(/\/api\/v1\/?$/, '').replace(/\/$/, '');
    if (origin) return `${origin}${trimmed}`;
  }
  return null;
}

const PHOTOS_KEY = 'cullinos.pos.showPhotos';

/** Photos mode is the default. Compact is stored as "0". */
export function loadShowPhotos(): boolean {
  try {
    return localStorage.getItem(PHOTOS_KEY) !== '0';
  } catch {
    return true;
  }
}

export function saveShowPhotos(on: boolean): void {
  try {
    localStorage.setItem(PHOTOS_KEY, on ? '1' : '0');
  } catch {
    /* private mode */
  }
}
