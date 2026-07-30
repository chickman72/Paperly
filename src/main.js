const path = require('node:path');
const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const { fetchImage, trackUnsplashDownload } = require('./image-library');
const { applyWallpaper } = require('./wallpaper');
const { loadSettings, saveSettings } = require('./settings');
const { createUpdateController } = require('./updater');

let mainWindow;
let tray;
let settings;
let rotationTimer;
let updateController;

function createWindow(showOnReady = true) {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 940,
    minHeight: 680,
    title: 'Paperly',
    backgroundColor: '#efece5',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (showOnReady) mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('close', (event) => {
    if (settings?.rotationEnabled && !app.isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  // Windows tray icons need a raster source. SVG data URLs can produce a
  // non-empty NativeImage whose pixels are nevertheless transparent there.
  const icon = nativeImage.createFromBuffer(Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAIKSURBVFhHxZexS8NAFMYzOvofRMhdcqmKQUTqUFEoRSgiBamISkUR3HSSUhA7KN1tQbfaTXBw7FIQdSid6uIkIoLg4CC41O30RVKbd01t0jQ++FF493Lfl3vXcCdJHYKGqEE1uk51JesZeD5EDTy3Y6iqyigjl6pOuN9QRsqEkTDWbAa4VXXSwA/6DdWVnCzLAzZxopNtXNhXmHLSFIdlD+LNMZqmzPwY0MkVHgwCqpMnCXqBB4JEgl2Jk34wF4/x1dQKX0jMC2OtSCojuzjZK0e5Q94aZ6WiUGMhwccCJ3sB3rxdbG5tCLWA7wYOsvtY24x84VioBXw3AH1vF+nMnlAL+G4AuLm9tonX7+p81BgW6oC+GACgFbDssCGdxAFPBsKRkJDzimsD0fgof/5c4atbE8KYF1wZGJ9kvPa4yF/5Gn/4WDbN4Bq3uDJwUYmb4hb1l6RpCtdNR517junaQCYXsYlblGsLfMRQm3U7mSkzD794jnZ0ZSCZGheEWzk9j5l1lrhFNyb+NAA7/v5tSRDF4PZ0a6KjAVjayl1CmNQtnUx0NJAvRYXJvOJkwtEA7O5cYdZX2v1j4DyQxskgkdSQMoeTQSLJY/IgTgaJeSqG0ykeCIjGz7H8v9rASPr3cqKTolDQV5RqUxwC9gJcHsXCfqBUNU0bshmwwrygMvIuPuQLDduyf8cX8xVOXdkdMtEAAAAASUVORK5CYII=',
    'base64'
  ));
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('Paperly');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Paperly', click: () => { mainWindow.show(); mainWindow.focus(); } },
    {
      label: 'Refresh now',
      click: () => rotateNow().then(scheduleRotation).catch(() => {})
    },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.isQuitting = true; app.quit(); } }
  ]));
  tray.on('double-click', () => mainWindow.show());
}

async function persist(patch) {
  settings = { ...settings, ...patch };
  await saveSettings(app.getPath('userData'), settings);
  return settings;
}

function broadcastStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('rotation-status', payload);
}

function broadcastUpdateStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update-status', payload);
  }
}

async function rotateNow(image = null) {
  try {
    const selected = image || await fetchImage({
      ...settings,
      excludeImageId: settings.currentImage?.id
    });
    const result = await applyWallpaper(
      selected,
      settings.targets,
      path.join(app.getPath('userData'), 'wallpapers')
    );
    if (selected.provider === 'unsplash') {
      trackUnsplashDownload(selected, settings.unsplashAccessKey).catch(() => {});
    }
    const nextRefreshAt = settings.rotationEnabled
      ? Date.now() + settings.intervalMinutes * 60_000
      : null;
    await persist({ currentImage: selected, nextRefreshAt });
    broadcastStatus({ ok: true, message: result.message, currentImage: selected, nextRefreshAt });
    return { ...result, currentImage: selected, nextRefreshAt };
  } catch (error) {
    broadcastStatus({ ok: false, message: error.message });
    throw error;
  }
}

function scheduleRotation() {
  clearTimeout(rotationTimer);
  rotationTimer = null;
  if (!settings.rotationEnabled) return;

  const period = settings.intervalMinutes * 60_000;
  const nextRefreshAt = settings.nextRefreshAt || Date.now() + period;
  const delay = Math.max(0, nextRefreshAt - Date.now());
  rotationTimer = setTimeout(async () => {
    try {
      await rotateNow();
    } catch {
      // The next interval should still be scheduled after a transient failure.
      await persist({ nextRefreshAt: Date.now() + period });
    } finally {
      scheduleRotation();
    }
  }, delay);
}

function setLaunchAtLogin(enabled) {
  const options = {
    openAtLogin: enabled,
    path: process.execPath,
    args: ['--hidden']
  };

  // In development, Windows must also be told which Electron app to open.
  if (!app.isPackaged) options.args.push(app.getAppPath());
  app.setLoginItemSettings(options);
}

function registerIpc() {
  ipcMain.handle('settings:get', () => settings);
  ipcMain.handle('updates:get', () => updateController.getState());
  ipcMain.handle('updates:check', () => updateController.check());
  ipcMain.handle('updates:download', () => updateController.download());
  ipcMain.handle('updates:install', () => updateController.install());
  ipcMain.handle('images:search', async (_event, searchOptions) => {
    const image = await fetchImage({
      ...searchOptions,
      excludeImageId: settings.currentImage?.id
    });
    await persist(searchOptions);
    return image;
  });
  ipcMain.handle('wallpaper:apply', async (_event, image, targets) => {
    await persist({ targets, currentImage: image });
    const result = await rotateNow(image);
    scheduleRotation();
    return result;
  });
  ipcMain.handle('rotation:set', async (_event, payload) => {
    await persist({
      keywords: payload.keywords,
      source: payload.source,
      unsplashAccessKey: payload.unsplashAccessKey,
      filters: payload.filters,
      intervalMinutes: payload.intervalMinutes,
      targets: payload.targets,
      rotationEnabled: payload.enabled,
      nextRefreshAt: payload.enabled ? Date.now() + payload.intervalMinutes * 60_000 : null
    });
    scheduleRotation();
    return settings;
  });
  ipcMain.handle('startup:set', async (_event, enabled) => {
    setLaunchAtLogin(Boolean(enabled));
    await persist({ launchAtLogin: Boolean(enabled) });
    return settings;
  });
  ipcMain.handle('source:open', async (_event, url) => {
    const parsed = new URL(url);
    const allowedHosts = new Set(['commons.wikimedia.org', 'unsplash.com', 'www.unsplash.com']);
    if (parsed.protocol !== 'https:' || !allowedHosts.has(parsed.hostname)) {
      throw new Error('Invalid source URL.');
    }
    await shell.openExternal(url);
  });
}

app.whenReady().then(async () => {
  settings = await loadSettings(app.getPath('userData'));
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  // Keep Windows' startup registration in sync with the saved preference.
  setLaunchAtLogin(settings.launchAtLogin);
  updateController = createUpdateController({
    updater: autoUpdater,
    isPackaged: () => app.isPackaged,
    getVersion: () => app.getVersion(),
    broadcast: broadcastUpdateStatus,
    beforeInstall: () => { app.isQuitting = true; }
  });
  registerIpc();
  createWindow(!process.argv.includes('--hidden'));
  createTray();
  scheduleRotation();
  app.on('second-instance', () => {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else mainWindow.show();
  });
});

app.on('before-quit', () => { app.isQuitting = true; });
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !settings?.rotationEnabled) app.quit();
});
