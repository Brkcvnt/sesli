const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sesliClient', {
  platform: process.argv.find(value => value.startsWith('--sesli-platform=')).slice(17),
  version: process.argv.find(value => value.startsWith('--sesli-version=')).slice(16),
});
contextBridge.exposeInMainWorld('sesliUpdater', {
  install: () => ipcRenderer.invoke('install-update'),
  onStatus: callback => ipcRenderer.on('update-status', (_event, value) => callback(value)),
});
