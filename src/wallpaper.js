const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;

function safeImageName(url) {
  const extension = path.extname(new URL(url).pathname).toLowerCase();
  const safeExtension = ['.jpg', '.jpeg', '.png'].includes(extension) ? extension : '.jpg';
  return `paperly-${crypto.randomUUID()}${safeExtension}`;
}

async function downloadImage(url, destinationDirectory, fetchImpl = fetch) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:') throw new Error('Only secure image URLs are supported.');

  const response = await fetchImpl(parsed, {
    redirect: 'follow',
    headers: { 'User-Agent': 'Paperly/1.0 (desktop wallpaper app)' }
  });
  if (!response.ok) throw new Error(`Image download failed (${response.status}).`);

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) throw new Error('The selected file is not an image.');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) throw new Error('The image file is too large or empty.');

  await fs.mkdir(destinationDirectory, { recursive: true });
  const destination = path.join(destinationDirectory, safeImageName(url));
  await fs.writeFile(destination, buffer);
  return destination;
}

function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

async function runPowerShell(script) {
  return execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
    { windowsHide: true, timeout: 20_000 }
  );
}

async function setDesktopWallpaper(imagePath) {
  const script = [
    "Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public class NativeWallpaper { [DllImport(\"user32.dll\", SetLastError=true)] public static extern bool SystemParametersInfo(int action, int param, string value, int flags); }'",
    `$ok = [NativeWallpaper]::SystemParametersInfo(20, 0, ${psQuote(imagePath)}, 3)`,
    "if (-not $ok) { throw 'Windows rejected the desktop wallpaper update.' }"
  ].join('; ');
  await runPowerShell(script);
}

function buildLockScreenScript(imagePath) {
  return [
    'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
    '[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null',
    '[Windows.System.UserProfile.UserProfilePersonalizationSettings, Windows.System.UserProfile, ContentType = WindowsRuntime] | Out-Null',
    'function Await-Operation($operation, [Type] $resultType) {',
    '  $method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq "AsTask" -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1',
    '  $task = $method.MakeGenericMethod($resultType).Invoke($null, @($operation))',
    '  $task.GetAwaiter().GetResult()',
    '}',
    `$file = Await-Operation ([Windows.Storage.StorageFile]::GetFileFromPathAsync(${psQuote(imagePath)})) ([Windows.Storage.StorageFile])`,
    'if (-not [Windows.System.UserProfile.UserProfilePersonalizationSettings]::IsSupported()) { throw "Windows does not support lock-screen personalization on this device." }',
    '$profile = [Windows.System.UserProfile.UserProfilePersonalizationSettings]::Current',
    '$updated = Await-Operation ($profile.TrySetLockScreenImageAsync($file)) ([Boolean])',
    'if (-not $updated) { throw "Windows rejected the lock-screen wallpaper update." }'
  ].join('; ');
}

async function setLockScreenWallpaper(imagePath) {
  await runPowerShell(buildLockScreenScript(imagePath));
}

async function applyWallpaper(image, targets, cacheDirectory, fetchImpl = fetch) {
  if (process.platform !== 'win32') {
    throw new Error('Native wallpaper updates are currently supported on Windows only.');
  }
  if (!targets.desktop && !targets.lockScreen) {
    throw new Error('Select Desktop, Lock screen, or both.');
  }

  const imagePath = await downloadImage(image.downloadUrl, cacheDirectory, fetchImpl);
  const results = [];
  if (targets.desktop) {
    await setDesktopWallpaper(imagePath);
    results.push('desktop');
  }
  if (targets.lockScreen) {
    try {
      await setLockScreenWallpaper(imagePath);
      results.push('lock screen');
    } catch (error) {
      if (!results.length) throw error;
      return {
        imagePath,
        message: 'Desktop updated. Windows policy prevented the lock screen update.',
        partial: true
      };
    }
  }
  return { imagePath, message: `Updated ${results.join(' and ')}.`, partial: false };
}

module.exports = { applyWallpaper, buildLockScreenScript, downloadImage, safeImageName };
