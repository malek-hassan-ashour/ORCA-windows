const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('orcaDesktop', {
  platform: process.platform,
  isElectron: true
});
