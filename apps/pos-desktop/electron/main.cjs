const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');
const { readStoreServerUrl, writeStoreServerUrl } = require('./store-server.cjs');

const NATIVE_CLIENT = 'pos-desktop';
const APP_PATH = '/pos';

/** Local store server (offline mode); null = bundled build talking to the cloud. */
let storeServerUrl = null;
let mainWin = null;
let settingsWin = null;

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function storeServerHost() {
  return storeServerUrl ? new URL(storeServerUrl).hostname : null;
}

/** Stamp X-Cullinos-Client on API calls. file:// cannot satisfy Turnstile's hostname check. */
function attachNativeClientHeader() {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      const requestHeaders = { ...details.requestHeaders };
      try {
        const host = new URL(details.url).hostname;
        if (
          host === 'api.cullinos.com' ||
          host === 'localhost' ||
          host === '127.0.0.1' ||
          host === storeServerHost()
        ) {
          requestHeaders['X-Cullinos-Client'] = NATIVE_CLIENT;
        }
      } catch {
        // Leave non-HTTP URLs unchanged.
      }
      callback({ requestHeaders });
    },
  );
}

function resolveIndexHtml() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'app', 'index.html');
  }
  return path.join(__dirname, '../../pos/dist/index.html');
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
    title: 'Cullinos POS',
  });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 's') {
      event.preventDefault();
      openStoreServerDialog();
    }
  });
  mainWin = win;
  win.on('closed', () => {
    if (mainWin === win) mainWin = null;
  });
  loadApp(win);
}

function loadApp(win) {
  if (storeServerUrl) void win.loadURL(storeServerUrl + APP_PATH);
  else void win.loadFile(resolveIndexHtml());
}

/** Ctrl+Shift+S: set or clear the store server address. */
function openStoreServerDialog() {
  if (settingsWin) {
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 440,
    height: 230,
    resizable: false,
    minimizable: false,
    maximizable: false,
    parent: mainWin ?? undefined,
    modal: Boolean(mainWin),
    autoHideMenuBar: true,
    title: 'Store server',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'store-server-preload.cjs'),
    },
  });
  settingsWin.on('closed', () => {
    settingsWin = null;
  });
  void settingsWin.loadFile(path.join(__dirname, 'store-server.html'), {
    query: { current: storeServerUrl ?? '' },
  });
}

ipcMain.handle('store-server:save', (event, raw) => {
  if (!settingsWin || event.sender !== settingsWin.webContents) return { error: 'Not allowed' };
  try {
    storeServerUrl = writeStoreServerUrl(settingsPath(), raw);
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
  settingsWin.close();
  if (mainWin) loadApp(mainWin);
  return { ok: true };
});

app.whenReady().then(() => {
  storeServerUrl = readStoreServerUrl(settingsPath());
  attachNativeClientHeader();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
