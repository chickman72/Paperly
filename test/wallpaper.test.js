const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildLockScreenScript,
  powerShellErrorMessage,
  safeImageName
} = require('../src/wallpaper');

test('safeImageName accepts supported image extensions only', () => {
  assert.match(safeImageName('https://example.test/photo.JPEG?download=1'), /^paperly-[\w-]+\.jpeg$/);
  assert.match(safeImageName('https://example.test/photo.webp'), /^paperly-[\w-]+\.jpg$/);
});

test('safeImageName creates a new path for every download', () => {
  assert.notEqual(
    safeImageName('https://example.test/photo.jpg'),
    safeImageName('https://example.test/photo.jpg')
  );
});

test('lock screen uses the Windows per-user API instead of policy registry keys', () => {
  const script = buildLockScreenScript("C:\\Pictures\\paperly's image.jpg");
  assert.match(script, /LockScreen.*SetImageFileAsync/);
  assert.doesNotMatch(script, /TrySetLockScreenImageAsync/);
  assert.match(script, /paperly''s image\.jpg/);
  assert.doesNotMatch(script, /PersonalizationCSP|New-ItemProperty/);
});

test('PowerShell lock-screen errors retain the useful Windows failure', () => {
  const message = powerShellErrorMessage({
    stderr: [
      'Exception calling "GetResult" with "0" argument(s): "Access is denied. (0x80070005)"',
      'At line:1 char:20',
      '+ $task.GetAwaiter().GetResult()',
      '    + CategoryInfo : NotSpecified'
    ].join('\r\n')
  });
  assert.equal(
    message,
    'Exception calling "GetResult" with "0" argument(s): "Access is denied. (0x80070005)"'
  );
});
