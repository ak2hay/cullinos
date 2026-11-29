import { describe, expect, it } from 'vitest';
import { resolveMenuImageUrl } from './menu-image';

const ORIGIN = 'https://api.cullinos.com/api/v1';

describe('resolveMenuImageUrl', () => {
  it('keeps the uploaded product photo URL', () => {
    const url = 'https://cdn.example/marketing/orgs/org1/menu/paneer.jpg?v=1';
    expect(resolveMenuImageUrl(url, ORIGIN)).toBe(url);
  });

  it('loads root-relative menu files from the API host', () => {
    expect(resolveMenuImageUrl('/demo-menu/samosa.webp', ORIGIN)).toBe(
      'https://api.cullinos.com/demo-menu/samosa.webp',
    );
    expect(resolveMenuImageUrl('/catalog-placeholders/burgers.webp', ORIGIN)).toBe(
      'https://api.cullinos.com/catalog-placeholders/burgers.webp',
    );
  });

  it('returns null when the item has no photo', () => {
    expect(resolveMenuImageUrl(null, ORIGIN)).toBeNull();
    expect(resolveMenuImageUrl('  ', ORIGIN)).toBeNull();
  });
});
