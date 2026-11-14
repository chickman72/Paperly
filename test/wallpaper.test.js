const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  buildLockScreenScript,
  createWallpaperApplier,
  powerShellErrorMessage,
  safeImageName
} = require('../src/wallpaper');

async function cacheFixture(t, overrides = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'paperly-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const oldDesktop = path.join(directory, safeImageName('https://example.test/desktop.jpg'));
  const oldLockScreen = path.join(directory, safeImageName('https://example.test/lock.png'));
  const unused = path.join(directory, safeImageName('https://example.test/unused.jpg'));
  await Promise.all([oldDesktop, oldLockScreen, unused].map(file => fs.writeFile(file, 'old')));
  const options = {
    platform: 'win32',
    desktop: async () => {},
    lockScreen: async () => {},
    currentPaths: async () => ({ desktop: oldDesktop, lockScreen: oldLockScreen }),
    ...overrides
  };
  const apply = createWallpaperApplier(options);
  const fetchImage = async () => new Response('new image', { headers: { 'content-type': 'image/jpeg' } });
  const change = (targets, applier = apply) => applier(
    { downloadUrl: 'https://example.test/new.jpg' }, targets, directory, fetchImage
  );
  return { directory, oldDesktop, oldLockScreen, unused, options, change };
}

test('wallpaper changes purge legacy downloads but retain the unchanged target and user files', async (t) => {
  const fixture = await cacheFixture(t);
  const userFile = path.join(fixture.directory, 'holiday.jpg');
  const subdirectory = path.join(fixture.directory, safeImageName('https://example.test/folder.jpg'));
  await fs.writeFile(userFile, 'user image');
  await fs.mkdir(subdirectory);
  const first = await fixture.change({ desktop: true });
  assert.equal(await fs.readFile(first.imagePath, 'utf8'), 'new image');
  assert.equal(await fs.readFile(fixture.oldLockScreen, 'utf8'), 'old');
  await assert.rejects(fs.access(fixture.oldDesktop), { code: 'ENOENT' });
  await assert.rejects(fs.access(fixture.unused), { code: 'ENOENT' });
  assert.equal(await fs.readFile(userFile, 'utf8'), 'user image');
  assert.equal((await fs.stat(subdirectory)).isDirectory(), true);

  const restarted = createWallpaperApplier({
    ...fixture.options,
    currentPaths: async () => { throw new Error('Saved paths should survive restarts'); }
  });
  const second = await fixture.change({ lockScreen: true }, restarted);
  await fs.access(first.imagePath);
  await fs.access(second.imagePath);
  await assert.rejects(fs.access(fixture.oldLockScreen), { code: 'ENOENT' });
  const third = await fixture.change({ desktop: true, lockScreen: true }, restarted);
  const images = (await fs.readdir(fixture.directory)).filter(name => /^paperly-.*\.jpg$/.test(name) && name !== path.basename(subdirectory));
  assert.deepEqual(images, [path.basename(third.imagePath)]);
});

test('partial updates preserve the prior lock screen and the new desktop', async (t) => {
  const fixture = await cacheFixture(t, { lockScreen: async () => { throw new Error('Access denied'); } });
  const result = await fixture.change({ desktop: true, lockScreen: true });
  assert.equal(result.partial, true);
  assert.match(result.message, /Desktop updated, but Access denied/);
  await fs.access(result.imagePath);
  await fs.access(fixture.oldLockScreen);
  await assert.rejects(fs.access(fixture.oldDesktop), { code: 'ENOENT' });
});

test('failed updates discard the download and leave existing wallpapers intact', async (t) => {
  for (const target of ['desktop', 'lockScreen']) {
    const fixture = await cacheFixture(t, { [target]: async () => { throw new Error('Windows failure'); } });
    const before = await fs.readdir(fixture.directory);
    await assert.rejects(fixture.change({ [target]: true }), /Windows failure/);
    assert.deepEqual(await fs.readdir(fixture.directory), before);
  }
});

test('overlapping wallpaper changes run sequentially and retain only the last image', async (t) => {
  let inProgress = 0;
  const fixture = await cacheFixture(t, {
    desktop: async () => {
      assert.equal(inProgress++, 0);
      await new Promise(resolve => setImmediate(resolve));
      inProgress--;
    }
  });
  const results = await Promise.all(Array.from({ length: 3 }, () => fixture.change({ desktop: true, lockScreen: true })));
  const images = (await fs.readdir(fixture.directory)).filter(name => name.startsWith('paperly-'));
  assert.deepEqual(images, [path.basename(results[2].imagePath)]);
});

test('cleanup waits when active wallpapers cannot be determined', async (t) => {
  const fixture = await cacheFixture(t, { currentPaths: async () => { throw new Error('Unavailable'); } });
  const result = await fixture.change({ desktop: true });
  await fs.access(fixture.oldDesktop);
  await fs.access(fixture.oldLockScreen);
  await fs.access(fixture.unused);
  await fs.access(result.imagePath);
  const next = await fixture.change({ desktop: true, lockScreen: true });
  const images = (await fs.readdir(fixture.directory)).filter(name => name.startsWith('paperly-'));
  assert.deepEqual(images, [path.basename(next.imagePath)]);
});

test('state-write failures defer deletion and preserve active images for a later retry', async (t) => {
  const fixture = await cacheFixture(t);
  const blockedState = path.join(fixture.directory, 'active-wallpapers.json.tmp');
  await fs.mkdir(blockedState);
  t.mock.method(console, 'warn', () => {});
  const first = await fixture.change({ desktop: true });
  await fs.access(first.imagePath);
  await fs.access(fixture.oldLockScreen);
  await fs.access(fixture.unused);
  await fs.rmdir(blockedState);
  const second = await fixture.change({ lockScreen: true });
  await fs.access(first.imagePath);
  await fs.access(second.imagePath);
  await assert.rejects(fs.access(fixture.unused), { code: 'ENOENT' });
});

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
