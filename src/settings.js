const fs = require('node:fs/promises');
const path = require('node:path');

const DEFAULTS = {
  keywords: 'misty mountains, quiet forests',
  source: 'commons',
  unsplashAccessKey: '',
  filters: { excludePeople: true, saferImages: true },
  intervalMinutes: 60,
  targets: { desktop: true, lockScreen: false },
  rotationEnabled: false,
  launchAtLogin: false,
  currentImage: null,
  nextRefreshAt: null
};

async function loadSettings(userDataPath) {
  try {
    const raw = await fs.readFile(path.join(userDataPath, 'settings.json'), 'utf8');
    const stored = JSON.parse(raw);
    return {
      ...DEFAULTS,
      ...stored,
      filters: { ...DEFAULTS.filters, ...stored.filters },
      targets: { ...DEFAULTS.targets, ...stored.targets }
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

async function saveSettings(userDataPath, settings) {
  await fs.mkdir(userDataPath, { recursive: true });
  await fs.writeFile(
    path.join(userDataPath, 'settings.json'),
    JSON.stringify(settings, null, 2),
    'utf8'
  );
}

module.exports = { DEFAULTS, loadSettings, saveSettings };
