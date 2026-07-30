const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const UNSPLASH_API = 'https://api.unsplash.com';
const MIN_WIDTH = 1920;
const MIN_HEIGHT = 1080;
const PEOPLE_TERMS = /\b(person|people|woman|women|man|men|girl|girls|boy|boys|child|children|baby|babies|couple|crowd|portrait|selfie|model|face|human)\b/i;
const ADULT_TERMS = /\b(adult|nude|nudity|naked|erotic|explicit|sexual|lingerie|boudoir|porn)\b/i;

function parseKeywords(value) {
  const unique = new Set(
    String(value || '')
      .split(',')
      .map((keyword) => keyword.trim())
      .filter(Boolean)
      .map((keyword) => keyword.slice(0, 60))
  );
  return [...unique].slice(0, 8);
}

function stripMarkup(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .trim();
}

function normalizePage(page) {
  const info = page.imageinfo?.[0];
  if (!info || !info.url || !info.width || !info.height) return null;
  if (info.width < MIN_WIDTH || info.height < MIN_HEIGHT) return null;
  if (!/\.(jpe?g|png)(?:$|\?)/i.test(info.url)) return null;

  const metadata = info.extmetadata || {};
  const title = page.title.replace(/^File:/, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ');
  return {
    id: String(page.pageid),
    title,
    width: info.width,
    height: info.height,
    previewUrl: info.thumburl || info.url,
    downloadUrl: info.url,
    sourceUrl: info.descriptionurl || `https://commons.wikimedia.org/?curid=${page.pageid}`,
    creator: stripMarkup(metadata.Artist?.value) || 'Wikimedia Commons contributor',
    license: stripMarkup(metadata.LicenseShortName?.value) || 'See source for license',
    description: stripMarkup(metadata.ImageDescription?.value).slice(0, 220),
    filterText: [
      title,
      stripMarkup(metadata.ImageDescription?.value),
      stripMarkup(metadata.Categories?.value)
    ].join(' '),
    provider: 'commons'
  };
}

function imagePassesFilters(image, filters = {}) {
  const text = `${image.title || ''} ${image.description || ''} ${image.filterText || ''}`;
  if (filters.excludePeople && PEOPLE_TERMS.test(text)) return false;
  if (filters.saferImages && ADULT_TERMS.test(text)) return false;
  return true;
}

async function fetchFromCommons(keywords, filters = {}, fetchImpl = fetch, excludeImageId = null) {
  const terms = parseKeywords(keywords);
  if (!terms.length) throw new Error('Add at least one keyword to find wallpapers.');

  const maxAttempts = Math.max(6, terms.length * 2);
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const term = terms[Math.floor(Math.random() * terms.length)];
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      generator: 'search',
      gsrsearch: `${term} photograph`,
      gsrnamespace: '6',
      gsrlimit: '1',
      gsroffset: String(attempt === maxAttempts - 1 ? 0 : Math.floor(Math.random() * 50)),
      prop: 'imageinfo',
      iiprop: 'url|size|extmetadata',
      iiurlwidth: '2400',
      origin: '*'
    });
    const response = await fetchImpl(`${COMMONS_API}?${params}`, {
      headers: { 'User-Agent': 'Paperly/1.0 (desktop wallpaper app)' }
    });
    if (!response.ok) throw new Error(`Image library returned ${response.status}.`);
    const payload = await response.json();
    const image = (payload.query?.pages || [])
      .map(normalizePage)
      .filter(Boolean)
      .find((candidate) => (
        candidate.id !== excludeImageId
        && imagePassesFilters(candidate, filters)
      ));
    if (image) return image;
  }

  throw new Error('No HD images matched those keywords. Try a broader subject.');
}

function withImageParameters(url, parameters) {
  const result = new URL(url);
  for (const [key, value] of Object.entries(parameters)) result.searchParams.set(key, value);
  return result.toString();
}

function normalizeUnsplashPhoto(photo) {
  if (!photo?.id || !photo.urls?.raw || !photo.width || !photo.height) return null;
  if (photo.width < MIN_WIDTH || photo.height < MIN_HEIGHT) return null;
  const description = photo.description || photo.alt_description || '';
  const tagText = (photo.tags || []).map((tag) => tag.title || '').join(' ');
  return {
    id: `unsplash-${photo.id}`,
    title: description || 'Untitled photograph',
    width: photo.width,
    height: photo.height,
    previewUrl: withImageParameters(photo.urls.raw, {
      w: '2400',
      fit: 'max',
      q: '85',
      fm: 'jpg'
    }),
    downloadUrl: withImageParameters(photo.urls.raw, {
      w: '3840',
      fit: 'max',
      q: '90',
      fm: 'jpg'
    }),
    sourceUrl: `${photo.links.html}?utm_source=paperly&utm_medium=referral`,
    creator: photo.user?.name || 'Unsplash contributor',
    license: 'Unsplash',
    description: description.slice(0, 220),
    filterText: `${description} ${tagText}`,
    provider: 'unsplash',
    downloadLocation: photo.links.download_location
  };
}

async function fetchFromUnsplash(
  keywords,
  accessKey,
  filters = {},
  fetchImpl = fetch,
  excludeImageId = null
) {
  const terms = parseKeywords(keywords);
  if (!terms.length) throw new Error('Add at least one keyword to find wallpapers.');
  if (!String(accessKey || '').trim()) {
    throw new Error('Add an Unsplash Access Key to use the Unsplash library.');
  }

  const params = new URLSearchParams({
    query: terms.join(' '),
    orientation: 'landscape',
    content_filter: filters.saferImages ? 'high' : 'low'
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetchImpl(`${UNSPLASH_API}/photos/random?${params}`, {
      headers: {
        Authorization: `Client-ID ${String(accessKey).trim()}`,
        'Accept-Version': 'v1'
      }
    });
    if (response.status === 401 || response.status === 403) {
      throw new Error('Unsplash rejected that Access Key. Check it and try again.');
    }
    if (response.status === 429) {
      throw new Error('The Unsplash hourly search limit has been reached.');
    }
    if (!response.ok) throw new Error(`Unsplash returned ${response.status}.`);

    const image = normalizeUnsplashPhoto(await response.json());
    if (image && image.id !== excludeImageId && imagePassesFilters(image, filters)) {
      return image;
    }
  }
  throw new Error('No HD images matched those keywords and filters.');
}

async function fetchImage(options, fetchImpl = fetch) {
  if (options.source === 'unsplash') {
    return fetchFromUnsplash(
      options.keywords,
      options.unsplashAccessKey,
      options.filters,
      fetchImpl,
      options.excludeImageId
    );
  }
  return fetchFromCommons(options.keywords, options.filters, fetchImpl, options.excludeImageId);
}

async function trackUnsplashDownload(image, accessKey, fetchImpl = fetch) {
  if (image?.provider !== 'unsplash' || !image.downloadLocation || !accessKey) return;
  const url = new URL(image.downloadLocation);
  if (url.protocol !== 'https:' || url.hostname !== 'api.unsplash.com') return;
  const response = await fetchImpl(url, {
    headers: {
      Authorization: `Client-ID ${String(accessKey).trim()}`,
      'Accept-Version': 'v1'
    }
  });
  if (!response.ok) throw new Error(`Unsplash download tracking returned ${response.status}.`);
}

module.exports = {
  fetchImage,
  fetchFromCommons,
  fetchFromUnsplash,
  imagePassesFilters,
  normalizePage,
  normalizeUnsplashPhoto,
  parseKeywords,
  trackUnsplashDownload
};
