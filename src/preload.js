const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('paperly', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  searchImages: (keywords) => ipcRenderer.invoke('images:search', keywords),
  applyWallpaper: (image, targets) => ipcRenderer.invoke('wallpaper:apply', image, targets),
  setRotation: (payload) => ipcRenderer.invoke('rotation:set', payload),
  setLaunchAtLogin: (enabled) => ipcRenderer.invoke('startup:set', enabled),
  openSource: (url) => ipcRenderer.invoke('source:open', url),
  onRotationStatus: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('rotation-status', listener);
    return () => ipcRenderer.removeListener('rotation-status', listener);
  }
});
