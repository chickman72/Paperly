const elements = {
  keywords: document.querySelector('#keywords'),
  sourceOptions: [...document.querySelectorAll('.source-option')],
  unsplashKeyRow: document.querySelector('#unsplashKeyRow'),
  unsplashAccessKey: document.querySelector('#unsplashAccessKey'),
  unsplashHelp: document.querySelector('#unsplashHelpButton'),
  discover: document.querySelector('#discoverButton'),
  refresh: document.querySelector('#refreshButton'),
  preview: document.querySelector('#previewImage'),
  skeleton: document.querySelector('#imageSkeleton'),
  title: document.querySelector('#imageTitle'),
  resolution: document.querySelector('#resolutionBadge'),
  credit: document.querySelector('#imageCredit'),
  source: document.querySelector('#sourceButton'),
  desktop: document.querySelector('#desktopTarget'),
  lock: document.querySelector('#lockTarget'),
  interval: document.querySelector('#interval'),
  launchAtLogin: document.querySelector('#launchAtLogin'),
  excludePeople: document.querySelector('#excludePeople'),
  saferImages: document.querySelector('#saferImages'),
  rotation: document.querySelector('#rotationButton'),
  apply: document.querySelector('#applyButton'),
  status: document.querySelector('#rotationStatus'),
  statusText: document.querySelector('#rotationStatusText'),
  nextUpdateText: document.querySelector('#nextUpdateText'),
  updateVersion: document.querySelector('#updateVersion'),
  updateStatusText: document.querySelector('#updateStatusText'),
  updateProgress: document.querySelector('#updateProgress'),
  updateProgressFill: document.querySelector('#updateProgressFill'),
  updateButton: document.querySelector('#updateButton'),
  settingsButton: document.querySelector('#settingsButton'),
  settingsDialog: document.querySelector('#settingsDialog'),
  settingsCloseButton: document.querySelector('#settingsCloseButton'),
  toast: document.querySelector('#toast'),
  toastIcon: document.querySelector('#toastIcon'),
  toastText: document.querySelector('#toastText')
};

let displayedImage = null;
let rotationEnabled = false;
let nextRefreshAt = null;
let toastTimer;
let previewRequestId = 0;
let selectedSource = 'commons';
let updateState = null;

function currentImage() {
  return displayedImage;
}

function targets() {
  return { desktop: elements.desktop.checked, lockScreen: elements.lock.checked };
}

function filters() {
  return {
    excludePeople: elements.excludePeople.checked,
    saferImages: elements.saferImages.checked
  };
}

function searchOptions() {
  return {
    keywords: elements.keywords.value.trim(),
    source: selectedSource,
    unsplashAccessKey: elements.unsplashAccessKey.value.trim(),
    filters: filters()
  };
}

function selectSource(source) {
  selectedSource = source;
  elements.sourceOptions.forEach((button) => {
    button.classList.toggle('active', button.dataset.source === source);
  });
  elements.unsplashKeyRow.hidden = source !== 'unsplash';
  elements.credit.textContent = source === 'unsplash'
    ? 'Photos are provided by Unsplash.'
    : 'Images are sourced from Wikimedia Commons.';
}

function showToast(message, error = false) {
  clearTimeout(toastTimer);
  elements.toastText.textContent = message;
  elements.toastIcon.textContent = error ? '!' : '✓';
  elements.toast.classList.toggle('error', error);
  elements.toast.classList.add('show');
  toastTimer = setTimeout(() => elements.toast.classList.remove('show'), 3800);
}

function setBusy(button, busy, label) {
  button.disabled = busy;
  if (!button.dataset.label) button.dataset.label = button.textContent;
  button.textContent = busy ? label : button.dataset.label;
}

function displayImage(image) {
  if (!image) return;
  displayedImage = image;
  const requestId = ++previewRequestId;
  elements.preview.classList.remove('loaded');
  elements.skeleton.classList.remove('is-hidden', 'is-error');

  elements.preview.onload = () => {
    if (requestId !== previewRequestId) return;
    elements.preview.classList.add('loaded');
    elements.skeleton.classList.add('is-hidden');
  };
  elements.preview.onerror = () => {
    if (requestId !== previewRequestId) return;
    elements.preview.classList.remove('loaded');
    elements.skeleton.classList.add('is-error');
  };
  elements.preview.src = image.previewUrl;
  elements.preview.alt = image.description || image.title;
  elements.title.textContent = image.title;
  elements.resolution.textContent = `${image.width} × ${image.height}`;
  elements.credit.textContent = `${image.creator} · ${image.license}`;

  // Chromium may satisfy an image from memory before a newly assigned load
  // handler gets a turn. Resolve that cached-image path explicitly.
  if (elements.preview.complete && elements.preview.naturalWidth > 0) {
    elements.preview.classList.add('loaded');
    elements.skeleton.classList.add('is-hidden');
  }
}

async function discover(showSuccess = false) {
  const keywords = elements.keywords.value.trim();
  if (!keywords) {
    showToast('Add at least one keyword first.', true);
    elements.keywords.focus();
    return;
  }
  setBusy(elements.discover, true, 'Searching…');
  elements.refresh.classList.add('loading');
  try {
    displayImage(await window.paperly.searchImages(searchOptions()));
    if (showSuccess) showToast('Found a new HD image.');
  } catch (error) {
    showToast(error.message, true);
  } finally {
    setBusy(elements.discover, false);
    elements.refresh.classList.remove('loading');
  }
}

function updateRotationUi() {
  elements.status.classList.toggle('active', rotationEnabled);
  elements.statusText.textContent = rotationEnabled ? 'Rotation active' : 'Rotation off';
  elements.rotation.textContent = rotationEnabled ? 'Pause rotation' : 'Start rotation';
}

function updateCountdown() {
  if (!rotationEnabled || !nextRefreshAt) {
    elements.nextUpdateText.textContent = 'Rotation is paused';
    return;
  }
  const remaining = Math.max(0, nextRefreshAt - Date.now());
  const totalMinutes = Math.ceil(remaining / 60_000);
  if (totalMinutes >= 60) {
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    elements.nextUpdateText.textContent = `Next refresh in ${hours}h${minutes ? ` ${minutes}m` : ''}`;
  } else {
    elements.nextUpdateText.textContent = `Next refresh in ${totalMinutes} min`;
  }
}

function renderUpdateState(state) {
  updateState = state;
  elements.updateVersion.textContent = `Paperly ${state.currentVersion}`;
  elements.updateStatusText.textContent = state.message;
  elements.updateProgress.hidden = !['downloading', 'downloaded'].includes(state.status);
  elements.updateProgressFill.style.width = `${state.percent || 0}%`;
  elements.updateButton.disabled = ['checking', 'downloading'].includes(state.status);

  if (state.status === 'checking') {
    elements.updateButton.textContent = 'Checking…';
  } else if (state.status === 'available') {
    elements.updateButton.textContent = `Download ${state.availableVersion}`;
  } else if (state.status === 'downloading') {
    elements.updateButton.textContent = `Downloading ${Math.round(state.percent || 0)}%`;
  } else if (state.status === 'downloaded') {
    elements.updateButton.textContent = 'Install and restart';
  } else {
    elements.updateButton.textContent = 'Check for updates';
  }
}

async function handleUpdateAction() {
  if (!updateState) return;
  elements.updateButton.disabled = true;
  try {
    if (updateState.status === 'available') {
      renderUpdateState(await window.paperly.downloadUpdate());
    } else if (updateState.status === 'downloaded') {
      await window.paperly.installUpdate();
    } else {
      renderUpdateState(await window.paperly.checkForUpdates());
    }
  } catch (error) {
    showToast(error.message, true);
    elements.updateButton.disabled = false;
  }
}

async function applyCurrent() {
  const image = currentImage();
  if (!image) return;
  if (!elements.desktop.checked && !elements.lock.checked) {
    showToast('Choose Desktop, Lock screen, or both.', true);
    return;
  }
  setBusy(elements.apply, true, 'Applying…');
  try {
    const result = await window.paperly.applyWallpaper(image, targets());
    nextRefreshAt = result.nextRefreshAt;
    showToast(result.message, result.partial);
  } catch (error) {
    showToast(error.message, true);
  } finally {
    setBusy(elements.apply, false);
  }
}

async function toggleRotation() {
  if (!elements.desktop.checked && !elements.lock.checked) {
    showToast('Choose Desktop, Lock screen, or both.', true);
    return;
  }
  const enabled = !rotationEnabled;
  setBusy(elements.rotation, true, enabled ? 'Starting…' : 'Pausing…');
  try {
    const settings = await window.paperly.setRotation({
      enabled,
      keywords: elements.keywords.value.trim(),
      source: selectedSource,
      unsplashAccessKey: elements.unsplashAccessKey.value.trim(),
      filters: filters(),
      intervalMinutes: Number(elements.interval.value),
      targets: targets()
    });
    rotationEnabled = settings.rotationEnabled;
    nextRefreshAt = settings.nextRefreshAt;
    updateRotationUi();
    updateCountdown();
    showToast(rotationEnabled ? 'Rotation started. Paperly will stay in the tray.' : 'Rotation paused.');
  } catch (error) {
    showToast(error.message, true);
  } finally {
    elements.rotation.disabled = false;
  }
}

async function updateRunningInterval() {
  if (!rotationEnabled) return;
  try {
    const settings = await window.paperly.setRotation({
      enabled: true,
      keywords: elements.keywords.value.trim(),
      source: selectedSource,
      unsplashAccessKey: elements.unsplashAccessKey.value.trim(),
      filters: filters(),
      intervalMinutes: Number(elements.interval.value),
      targets: targets()
    });
    nextRefreshAt = settings.nextRefreshAt;
    updateCountdown();
    showToast('Refresh interval updated.');
  } catch (error) {
    showToast(error.message, true);
  }
}

async function updateLaunchAtLogin() {
  try {
    await window.paperly.setLaunchAtLogin(elements.launchAtLogin.checked);
    showToast(elements.launchAtLogin.checked
      ? 'Paperly will start with Windows.'
      : 'Windows startup disabled.');
  } catch (error) {
    elements.launchAtLogin.checked = !elements.launchAtLogin.checked;
    showToast(error.message, true);
  }
}

elements.discover.addEventListener('click', () => discover(true));
elements.refresh.addEventListener('click', () => discover(true));
elements.sourceOptions.forEach((button) => {
  button.addEventListener('click', () => selectSource(button.dataset.source));
});
elements.unsplashHelp.addEventListener('click', () => {
  window.paperly.openSource('https://unsplash.com/developers');
});
elements.apply.addEventListener('click', applyCurrent);
elements.rotation.addEventListener('click', toggleRotation);
elements.interval.addEventListener('change', updateRunningInterval);
elements.launchAtLogin.addEventListener('change', updateLaunchAtLogin);
elements.updateButton.addEventListener('click', handleUpdateAction);
elements.settingsButton.addEventListener('click', () => elements.settingsDialog.showModal());
elements.settingsCloseButton.addEventListener('click', () => elements.settingsDialog.close());
elements.settingsDialog.addEventListener('click', (event) => {
  if (event.target === elements.settingsDialog) elements.settingsDialog.close();
});
elements.source.addEventListener('click', () => {
  const image = currentImage();
  if (image) window.paperly.openSource(image.sourceUrl);
});
elements.keywords.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') discover(true);
});

window.paperly.onRotationStatus((status) => {
  if (status.ok) {
    nextRefreshAt = status.nextRefreshAt;
    displayImage(status.currentImage);
    showToast(status.message);
  } else {
    showToast(status.message, true);
  }
});
window.paperly.onUpdateStatus(renderUpdateState);

async function initialize() {
  const [settings, initialUpdateState] = await Promise.all([
    window.paperly.getSettings(),
    window.paperly.getUpdateState()
  ]);
  elements.keywords.value = settings.keywords;
  elements.unsplashAccessKey.value = settings.unsplashAccessKey || '';
  elements.excludePeople.checked = settings.filters.excludePeople;
  elements.saferImages.checked = settings.filters.saferImages;
  selectSource(settings.source || 'commons');
  elements.interval.value = String(settings.intervalMinutes);
  elements.launchAtLogin.checked = Boolean(settings.launchAtLogin);
  elements.desktop.checked = settings.targets.desktop;
  elements.lock.checked = settings.targets.lockScreen;
  rotationEnabled = settings.rotationEnabled;
  nextRefreshAt = settings.nextRefreshAt;
  updateRotationUi();
  updateCountdown();
  renderUpdateState(initialUpdateState);
  if (settings.currentImage) displayImage(settings.currentImage);
  else await discover(false);
}

setInterval(updateCountdown, 30_000);
initialize().catch((error) => showToast(error.message, true));
