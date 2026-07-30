const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('paperly', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  getUpdateState: () => ipcRenderer.invoke('updates:get'),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  downloadUpdate: () => ipcRenderer.invoke('updates:download'),
  installUpdate: () => ipcRenderer.invoke('updates:install'),
  searchImages: (keywords) => ipcRenderer.invoke('images:search', keywords),
  applyWallpaper: (image, targets) => ipcRenderer.invoke('wallpaper:apply', image, targets),
  setRotation: (payload) => ipcRenderer.invoke('rotation:set', payload),
  setLaunchAtLogin: (enabled) => ipcRenderer.invoke('startup:set', enabled),
  openSource: (url) => ipcRenderer.invoke('source:open', url),
  onRotationStatus: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('rotation-status', listener);
    return () => ipcRenderer.removeListener('rotation-status', listener);
  },
  onUpdateStatus: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('update-status', listener);
    return () => ipcRenderer.removeListener('update-status', listener);
  }
});
