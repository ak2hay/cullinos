const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cullinos', {
  saveStoreServerUrl: (url) => ipcRenderer.invoke('store-server:save', String(url ?? '')),
});
