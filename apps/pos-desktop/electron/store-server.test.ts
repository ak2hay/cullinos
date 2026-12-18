import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

// Both desktop shells ship their own copy; test them together so they stay in step.
describe.each(['../../pos-desktop/electron', '../../kds-desktop/electron'])('store-server (%s)', (dir) => {
  const { normalizeStoreServerUrl, readStoreServerUrl, writeStoreServerUrl } = require(
    `${dir}/store-server.cjs`,
  );

  it('accepts http(s) URLs and keeps only the origin', () => {
    expect(normalizeStoreServerUrl(' http://192.168.1.10 ')).toBe('http://192.168.1.10');
    expect(normalizeStoreServerUrl('http://store-pc:8080/pos/')).toBe('http://store-pc:8080');
    expect(normalizeStoreServerUrl('https://store.local')).toBe('https://store.local');
  });

  it('rejects blank, non-http and credentialed URLs', () => {
    for (const bad of [undefined, null, 42, '', '   ', '192.168.1.10', 'file:///etc/passwd', 'javascript:alert(1)', 'http://u:p@host']) {
      expect(normalizeStoreServerUrl(bad)).toBeNull();
    }
  });

  it('round-trips through settings.json, keeps other keys, and clears on blank', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'cullinos-')), 'settings.json');
    expect(readStoreServerUrl(file)).toBeNull();
    writeFileSync(file, JSON.stringify({ other: 1 }));
    expect(writeStoreServerUrl(file, 'http://10.0.0.5/')).toBe('http://10.0.0.5');
    expect(readStoreServerUrl(file)).toBe('http://10.0.0.5');
    expect(() => writeStoreServerUrl(file, 'ftp://x')).toThrow();
    expect(readStoreServerUrl(file)).toBe('http://10.0.0.5');
    expect(writeStoreServerUrl(file, '')).toBeNull();
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ other: 1 });
  });
});
