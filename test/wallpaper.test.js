const test = require('node:test');
const assert = require('node:assert/strict');
const { buildLockScreenScript, safeImageName } = require('../src/wallpaper');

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
  assert.match(script, /TrySetLockScreenImageAsync/);
  assert.match(script, /UserProfilePersonalizationSettings.*IsSupported/);
  assert.match(script, /paperly''s image\.jpg/);
  assert.doesNotMatch(script, /PersonalizationCSP|New-ItemProperty/);
});
