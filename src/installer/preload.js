const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('installer', {
  platform: process.platform,
  info: () => ipcRenderer.invoke('inst:info'),
  releases: () => ipcRenderer.invoke('inst:releases'),
  checksums: (rel) => ipcRenderer.invoke('inst:checksums', rel),
  chooseDir: (cur) => ipcRenderer.invoke('inst:choose-dir', cur),
  install: (payload) => ipcRenderer.invoke('inst:install', payload),
  cancel: () => ipcRenderer.invoke('inst:cancel'),
  uninstall: (payload) => ipcRenderer.invoke('inst:uninstall', payload),
  launch: (id) => ipcRenderer.invoke('inst:launch', id),
  openDir: () => ipcRenderer.invoke('inst:open-dir'),
  revealApp: (id) => ipcRenderer.invoke('inst:reveal-app', id),
  selfUpdate: (a) => ipcRenderer.invoke('inst:self-update', a),
  openLauncher: () => ipcRenderer.invoke('inst:open-launcher'),
  onProgress: (cb) => ipcRenderer.on('inst:progress', (_e, ev) => cb(ev)),
  minimize: () => ipcRenderer.send('win:minimize'),
  close: () => ipcRenderer.send('win:close'),
  openExternal: (url) => ipcRenderer.send('shell:open-external', url),
});
