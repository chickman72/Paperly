const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fetchFromCommons,
  fetchFromUnsplash,
  imagePassesFilters,
  normalizePage,
  normalizeUnsplashPhoto,
  parseKeywords
} = require('../src/image-library');

test('parseKeywords trims, deduplicates, and removes empty values', () => {
  assert.deepEqual(parseKeywords(' ocean, forest, ocean, , moonlight '), ['ocean', 'forest', 'moonlight']);
});

test('normalizePage keeps HD images and useful attribution', () => {
  const image = normalizePage({
    pageid: 42,
    title: 'File:Misty_Mountain.jpg',
    imageinfo: [{
      url: 'https://upload.wikimedia.org/misty.jpg',
      thumburl: 'https://upload.wikimedia.org/thumb/misty.jpg',
      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Misty_Mountain.jpg',
      width: 3840,
      height: 2160,
      extmetadata: {
        Artist: { value: '<b>Example Artist</b>' },
        LicenseShortName: { value: 'CC BY-SA 4.0' }
      }
    }]
  });
  assert.equal(image.title, 'Misty Mountain');
  assert.equal(image.creator, 'Example Artist');
  assert.equal(image.width, 3840);
});

test('normalizePage rejects images smaller than full HD', () => {
  assert.equal(normalizePage({
    pageid: 1,
    title: 'File:Small.jpg',
    imageinfo: [{ url: 'https://upload.wikimedia.org/small.jpg', width: 1280, height: 720 }]
  }), null);
});

test('people and adult filters use available descriptive metadata', () => {
  assert.equal(imagePassesFilters(
    { title: 'A portrait of a woman', description: '' },
    { excludePeople: true, saferImages: true }
  ), false);
  assert.equal(imagePassesFilters(
    { title: 'Quiet forest', description: 'Moss and trees' },
    { excludePeople: true, saferImages: true }
  ), true);
});

test('normalizes Unsplash photos and preserves attribution data', () => {
  const image = normalizeUnsplashPhoto({
    id: 'abc123',
    width: 4000,
    height: 2400,
    description: 'A quiet coast',
    urls: { raw: 'https://images.unsplash.com/photo-test?ixid=abc' },
    links: {
      html: 'https://unsplash.com/photos/abc123',
      download_location: 'https://api.unsplash.com/photos/abc123/download?ixid=abc'
    },
    user: { name: 'Example Photographer' },
    tags: [{ title: 'coast' }]
  });
  assert.equal(image.provider, 'unsplash');
  assert.equal(image.creator, 'Example Photographer');
  assert.match(image.previewUrl, /ixid=abc/);
  assert.equal(image.downloadLocation.includes('/download'), true);
});

test('Commons requests and returns one image at a time', async () => {
  let requestedUrl;
  const image = await fetchFromCommons('forest', {}, async (url) => {
    requestedUrl = new URL(url);
    return {
      ok: true,
      json: async () => ({
        query: {
          pages: [{
            pageid: 7,
            title: 'File:Forest.jpg',
            imageinfo: [{
              url: 'https://upload.wikimedia.org/forest.jpg',
              width: 3840,
              height: 2160
            }]
          }]
        }
      })
    };
  });

  assert.equal(requestedUrl.searchParams.get('gsrlimit'), '1');
  assert.equal(image.id, '7');
  assert.equal(Array.isArray(image), false);
});

test('Unsplash uses the single-photo random endpoint', async () => {
  let requestedUrl;
  const image = await fetchFromUnsplash('coast', 'key', {}, async (url) => {
    requestedUrl = new URL(url);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: 'one',
        width: 4000,
        height: 2400,
        urls: { raw: 'https://images.unsplash.com/photo-one' },
        links: {
          html: 'https://unsplash.com/photos/one',
          download_location: 'https://api.unsplash.com/photos/one/download'
        },
        user: { name: 'Photographer' }
      })
    };
  });

  assert.equal(requestedUrl.pathname, '/photos/random');
  assert.equal(image.id, 'unsplash-one');
  assert.equal(Array.isArray(image), false);
});
