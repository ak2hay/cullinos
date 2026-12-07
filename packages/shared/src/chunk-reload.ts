const KEY = 'cullinos:chunk-reload-at';

/**
 * After a deploy, an open tab asks for old hashed chunks that no longer exist.
 * Reload once to pick up the new build; the timestamp stops a reload loop if the
 * server itself is broken.
 */
export function installChunkReload(win: Window = window): void {
  win.addEventListener('vite:preloadError', (event) => {
    const last = Number(win.sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 60_000) return;
    win.sessionStorage.setItem(KEY, String(Date.now()));
    event.preventDefault();
    win.location.reload();
  });
}
