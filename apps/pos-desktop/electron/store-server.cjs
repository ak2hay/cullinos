// Optional local "store server" (offline mode). Keep in sync with apps/kds-desktop/electron/store-server.cjs.
const fs = require('fs');

/** `http(s)://host[:port]` origin (any path is dropped), or null when blank/invalid. */
function normalizeStoreServerUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname) return null;
  if (url.username || url.password) return null;
  return url.origin;
}

function readStoreServerUrl(settingsPath) {
  try {
    return normalizeStoreServerUrl(JSON.parse(fs.readFileSync(settingsPath, 'utf8')).storeServerUrl);
  } catch {
    return null;
  }
}

/** Saves a valid URL, or clears it when `raw` is blank. Throws on an invalid non-blank value. */
function writeStoreServerUrl(settingsPath, raw) {
  const blank = typeof raw !== 'string' || !raw.trim();
  const url = blank ? null : normalizeStoreServerUrl(raw);
  if (!blank && !url) throw new Error('Enter an http:// or https:// address, e.g. http://192.168.1.10');
  let settings = {};
  try {
    settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) || {};
  } catch {
    // Missing or corrupt file: start fresh.
  }
  if (url) settings.storeServerUrl = url;
  else delete settings.storeServerUrl;
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
  return url;
}

module.exports = { normalizeStoreServerUrl, readStoreServerUrl, writeStoreServerUrl };
