/**
 * Multi-source, geo-verified hero photo finder for the Slovak peaks catalog.
 *
 * Sources (in priority order):
 *   1. Geo-verified Wikipedia articles (sk, cs, pl, en) -> Wikidata P18 lead image & P373 Commons category
 *   2. Wikimedia Commons category files (from verified Wikidata P373)
 *   3. Wikimedia Commons geosearch near exact peak coordinates (radius 2.5 km)
 *   4. Wikimedia Commons full-text search (normalized name + mountain range variants)
 *   5. Openverse CC-licensed image search (Flickr / Wikimedia / Stock CC) as fallback
 *
 * Usage:
 *   npm run fetch:hero-photos
 *   npm run fetch:hero-photos -- --force
 *   npm run fetch:hero-photos -- --slugs=ostrva,baranec,tlsta
 *   npm run fetch:hero-photos -- --limit=5 --debug
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

type JsonRecord = Record<string, unknown>;

interface PeakSeed {
  slug: string;
  name: string;
  mountain_range: string;
  latitude: number;
  longitude: number;
  peak_elevation_m: number;
  hero_image_url?: string | null;
  hero_image_credit?: string | null;
  hero_image_caption?: string | null;
}

interface Candidate {
  title: string;
  url: string;
  mime: string;
  width: number;
  height: number;
  credit: string | null;
  source: 'wikidata-p18' | 'commons-category' | 'commons-geosearch' | 'commons-search' | 'openverse';
  description: string;
  categories: string;
  assessments: string;
  distanceKm: number | null;
}

const SEED_FILE = fileURLToPath(new URL('../src/data/peaks-seed.json', import.meta.url));
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const OPENVERSE_API = 'https://api.openverse.org/v1/images/';
const WIKI_LANGS = ['sk', 'cs', 'pl', 'en'] as const;
const USER_AGENT = 'TuristickyPanel/2.0 (https://github.com/MatejRagan/turisticky-panel; contact: opensource)';

const FORCE = process.argv.includes('--force');
const DEBUG = process.argv.includes('--debug');
const DRY_RUN = process.argv.includes('--dry-run');
const LIMIT_ARG = process.argv.find((arg) => arg.startsWith('--limit='));
const PROCESS_LIMIT = LIMIT_ARG ? Number(LIMIT_ARG.slice('--limit='.length)) : Number.POSITIVE_INFINITY;
const SLUGS_ARG = process.argv.find((arg) => arg.startsWith('--slugs='));
const ONLY_SLUGS = SLUGS_ARG
  ? new Set(SLUGS_ARG.slice('--slugs='.length).split(',').map((s) => s.trim()).filter(Boolean))
  : null;

const REJECT_PATTERN = new RegExp(
  [
    'map', 'mapa', 'locator', 'relief', 'logo', 'icon', 'coat.of.arms', 'erb', 'flag', 'vlajka',
    'vrcholova.kniha', 'kniha', 'book', 'razitko', 'peciatka',
    'smerovnik', 'rozcestnik', 'tabula', 'tabulka', 'znacka', 'znacenie', 'signpost', 'trail.sign', 'guidepost', 'infotabula', 'plaque', 'pametna',
    'hotel', 'arena', 'areal', 'stadion', 'parkovisko', 'parking', 'tunel', 'portal',
    'zjazdov', 'snezne.delo', 'snowmaking', 'ski.slope', 'ski.center', 'vlek', 'lanovka',
    'herbarium', 'kvet', 'flower', 'mushroom', 'huba', 'insect', 'beetle', 'butterfly',
    'bucina', 'kmen', 'bark', 'stump', 'pen', 'grave', 'hrob', 'cemetery', 'cintorin',
    '\\bles\\b', '\\bstrom\\b',
  ].join('|'),
  'i',
);

const SCENIC_BONUS_PATTERN = /panorama|panoramic|view|pohlad|pohled|vyhlad|widok|summit|vrchol|hreben|ridge|masiv|tatry|fatra|sunset|sunrise|zima|winter|autumn|jesen/i;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cleanHtml(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalized(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('sk');
}

function terms(value: string): string[] {
  return normalized(value)
    .split(/[^a-z0-9]+/)
    .filter((term) => term.length > 2 && !['vrch', 'stit', 'kopec', 'hora', 'pohorie', 'poloniny'].includes(term));
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

async function fetchJson(url: string, retries = 4): Promise<unknown> {
  for (let attempt = 0; attempt < retries; attempt += 1) {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 429 || response.status >= 500) {
      if (attempt === retries - 1) throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
      const retryAfter = Number(response.headers.get('retry-after'));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1_000 : 4_000 * (attempt + 1);
      if (DEBUG) console.warn(`Rate-limited/error (${response.status}), waiting ${waitMs}ms...`);
      await delay(waitMs);
      continue;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
    return response.json();
  }
  throw new Error('Exhausted retries');
}

function extField(metadata: JsonRecord, key: string): string {
  const entry = metadata[key];
  return isRecord(entry) ? cleanHtml(entry.value) : '';
}

function creditFromMetadata(metadata: JsonRecord): string | null {
  const artist = extField(metadata, 'Artist') || extField(metadata, 'Credit') || extField(metadata, 'Attribution') || 'Wikimedia Commons';
  const license = extField(metadata, 'LicenseShortName');
  const shortArtist = artist.length > 70 ? `${artist.slice(0, 67)}…` : artist;
  const parts = [shortArtist, license].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

function parseCommonsPages(
  body: unknown,
  source: Candidate['source'],
  peakLat: number,
  peakLon: number,
): Candidate[] {
  if (!isRecord(body) || !isRecord(body.query)) return [];
  const pages = body.query.pages;
  if (!isRecord(pages) && !Array.isArray(pages)) return [];

  return Object.values(pages).flatMap((rawPage) => {
    if (!isRecord(rawPage)) return [];
    const title = typeof rawPage.title === 'string' ? rawPage.title : '';
    const imageInfo = Array.isArray(rawPage.imageinfo) && isRecord(rawPage.imageinfo[0]) ? rawPage.imageinfo[0] : null;
    if (!imageInfo) return [];
    const metadata = isRecord(imageInfo.extmetadata) ? imageInfo.extmetadata : {};
    const mime = typeof imageInfo.thumbmime === 'string'
      ? imageInfo.thumbmime
      : typeof imageInfo.mime === 'string'
        ? imageInfo.mime
        : '';
    const url = typeof imageInfo.thumburl === 'string'
      ? imageInfo.thumburl
      : typeof imageInfo.url === 'string'
        ? imageInfo.url
        : '';
    const width = typeof imageInfo.thumbwidth === 'number'
      ? imageInfo.thumbwidth
      : typeof imageInfo.width === 'number'
        ? imageInfo.width
        : 0;
    const height = typeof imageInfo.thumbheight === 'number'
      ? imageInfo.thumbheight
      : typeof imageInfo.height === 'number'
        ? imageInfo.height
        : 0;

    if (!url || !mime.startsWith('image/') || mime === 'image/svg+xml' || /\.(svg|gif|tif|tiff|pdf)(?:$|\?)/i.test(url)) {
      return [];
    }
    if (width < 700 || height < 380) return [];

    const coords = Array.isArray(rawPage.coordinates) && isRecord(rawPage.coordinates[0]) ? rawPage.coordinates[0] : null;
    const lat = coords && typeof coords.lat === 'number' ? coords.lat : null;
    const lon = coords && typeof coords.lon === 'number' ? coords.lon : null;
    const distanceKm = lat !== null && lon !== null ? haversineKm(peakLat, peakLon, lat, lon) : null;

    return [{
      title,
      url,
      mime,
      width,
      height,
      credit: creditFromMetadata(metadata),
      source,
      description: [extField(metadata, 'ObjectName'), extField(metadata, 'ImageDescription')].filter(Boolean).join(' '),
      categories: extField(metadata, 'Categories'),
      assessments: extField(metadata, 'Assessments'),
      distanceKm,
    }];
  });
}

async function fetchCommonsFilesByTitles(
  titles: string[],
  source: Candidate['source'],
  peak: PeakSeed,
): Promise<Candidate[]> {
  if (titles.length === 0) return [];
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    titles: titles.slice(0, 30).join('|'),
    prop: 'imageinfo|coordinates',
    iiprop: 'extmetadata|url|mime|size',
    iiurlwidth: '1280',
  });
  const body = await fetchJson(`${COMMONS_API}?${params.toString()}`);
  return parseCommonsPages(body, source, peak.latitude, peak.longitude);
}

async function fetchCommonsCategoryCandidates(categoryName: string, peak: PeakSeed): Promise<Candidate[]> {
  const fullTitle = categoryName.startsWith('Category:') ? categoryName : `Category:${categoryName}`;
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'categorymembers',
    gcmtitle: fullTitle,
    gcmtype: 'file',
    gcmlimit: '40',
    prop: 'imageinfo|coordinates',
    iiprop: 'extmetadata|url|mime|size',
    iiurlwidth: '1280',
  });
  const body = await fetchJson(`${COMMONS_API}?${params.toString()}`);
  return parseCommonsPages(body, 'commons-category', peak.latitude, peak.longitude);
}

async function fetchCommonsGeosearchCandidates(peak: PeakSeed, radiusMeters = 2500): Promise<Candidate[]> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'geosearch',
    ggscoord: `${peak.latitude}|${peak.longitude}`,
    ggsradius: String(radiusMeters),
    ggsnamespace: '6',
    ggslimit: '30',
    prop: 'imageinfo|coordinates',
    iiprop: 'extmetadata|url|mime|size',
    iiurlwidth: '1280',
  });
  const body = await fetchJson(`${COMMONS_API}?${params.toString()}`);
  return parseCommonsPages(body, 'commons-geosearch', peak.latitude, peak.longitude);
}

async function fetchCommonsSearchCandidates(query: string, peak: PeakSeed): Promise<Candidate[]> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'search',
    gsrsearch: query,
    gsrnamespace: '6',
    gsrlimit: '25',
    prop: 'imageinfo|coordinates',
    iiprop: 'extmetadata|url|mime|size',
    iiurlwidth: '1280',
  });
  const body = await fetchJson(`${COMMONS_API}?${params.toString()}`);
  return parseCommonsPages(body, 'commons-search', peak.latitude, peak.longitude);
}

async function resolveGeoVerifiedWikidata(peak: PeakSeed): Promise<{
  qid: string | null;
  p18File: string | null;
  commonsCategory: string | null;
  pageImages: string[];
}> {
  const peakTerms = terms(peak.name);
  let bestQid: string | null = null;
  let bestScore = -1;
  const pageImages: string[] = [];

  const considerPages = (pages: unknown[]) => {
    for (const page of pages) {
      if (!isRecord(page) || typeof page.title !== 'string') continue;
      const normTitle = normalized(page.title);
      if (/klastor|abbey|kostol|church|obec|mestska|okres|ulica|stanica/.test(normTitle)) continue;
      const matchesName = peakTerms.length > 0 && peakTerms.every((term) => normTitle.includes(term));
      const partialMatch = peakTerms.some((term) => normTitle.includes(term));
      if (!matchesName && !partialMatch) continue;
      const coords = Array.isArray(page.coordinates) && isRecord(page.coordinates[0]) ? page.coordinates[0] : null;
      const lat = coords && typeof coords.lat === 'number' ? coords.lat : null;
      const lon = coords && typeof coords.lon === 'number' ? coords.lon : null;
      const dist = lat !== null && lon !== null ? haversineKm(peak.latitude, peak.longitude, lat, lon) : 99;
      if (dist > 4.5) continue;

      const qid = isRecord(page.pageprops) && typeof page.pageprops.wikibase_item === 'string'
        ? page.pageprops.wikibase_item
        : null;
      const pageImage = typeof page.pageimage === 'string' ? `File:${page.pageimage}` : null;
      const score = (matchesName ? 10 : 4) - dist;

      if (pageImage && !pageImages.includes(pageImage) && matchesName) pageImages.push(pageImage);
      if (qid && score > bestScore) {
        bestScore = score;
        bestQid = qid;
      }
    }
  };

  for (const lang of WIKI_LANGS) {
    try {
      const geoParams = new URLSearchParams({
        action: 'query',
        format: 'json',
        formatversion: '2',
        generator: 'geosearch',
        ggscoord: `${peak.latitude}|${peak.longitude}`,
        ggsradius: '3500',
        ggslimit: '25',
        prop: 'coordinates|pageprops|pageimages',
        piprop: 'name',
      });
      const geoBody = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?${geoParams.toString()}`);
      if (isRecord(geoBody) && isRecord(geoBody.query) && Array.isArray(geoBody.query.pages)) {
        considerPages(geoBody.query.pages);
      }

      if (!bestQid) {
        const searchParams = new URLSearchParams({
          action: 'query',
          format: 'json',
          formatversion: '2',
          generator: 'search',
          gsrsearch: peak.name,
          gsrlimit: '8',
          prop: 'coordinates|pageprops|pageimages',
          piprop: 'name',
        });
        const searchBody = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?${searchParams.toString()}`);
        if (isRecord(searchBody) && isRecord(searchBody.query) && Array.isArray(searchBody.query.pages)) {
          considerPages(searchBody.query.pages);
        }
      }

      if (bestQid && pageImages.length > 0) break;
    } catch (error) {
      if (DEBUG) console.warn(`Wiki lookup (${lang}) failed for ${peak.name}: ${String(error)}`);
    }
    await delay(150);
  }

  let p18File: string | null = null;
  let commonsCategory: string | null = null;

  if (bestQid) {
    try {
      const params = new URLSearchParams({
        action: 'wbgetentities',
        format: 'json',
        ids: bestQid,
        props: 'claims|sitelinks',
      });
      const body = await fetchJson(`${WIKIDATA_API}?${params.toString()}`);
      const entities = isRecord(body) && isRecord(body.entities) ? body.entities : null;
      const rawEntity = entities ? entities[bestQid] : null;
      const entity = isRecord(rawEntity) ? rawEntity : null;
      const claims = entity && isRecord(entity.claims) ? entity.claims : null;
      const readStringClaim = (prop: string): string | null => {
        const list = claims?.[prop];
        if (!Array.isArray(list) || !isRecord(list[0])) return null;
        const snak = list[0].mainsnak;
        if (!isRecord(snak) || !isRecord(snak.datavalue)) return null;
        return typeof snak.datavalue.value === 'string' ? snak.datavalue.value : null;
      };
      const rawP18 = readStringClaim('P18');
      if (rawP18) p18File = rawP18.startsWith('File:') ? rawP18 : `File:${rawP18}`;
      commonsCategory = readStringClaim('P373');
    } catch (error) {
      if (DEBUG) console.warn(`Wikidata lookup failed for ${bestQid}: ${String(error)}`);
    }
  }

  return { qid: bestQid, p18File, commonsCategory, pageImages };
}

async function fetchOpenverseCandidates(peak: PeakSeed): Promise<Candidate[]> {
  const cleanRange = peak.mountain_range.replace(/\s*\([^)]*\)/g, '').trim();
  const params = new URLSearchParams({
    q: `${peak.name} ${cleanRange}`,
    license_type: 'commercial,modification',
    aspect_ratio: 'wide',
    size: 'large',
    page_size: '10',
  });
  try {
    const body = await fetchJson(`${OPENVERSE_API}?${params.toString()}`, 2);
    if (!isRecord(body) || !Array.isArray(body.results)) return [];
    return body.results.flatMap((item) => {
      if (!isRecord(item)) return [];
      const url = typeof item.url === 'string' ? item.url : '';
      const title = typeof item.title === 'string' ? item.title : '';
      const width = typeof item.width === 'number' ? item.width : 0;
      const height = typeof item.height === 'number' ? item.height : 0;
      const creator = typeof item.creator === 'string' ? item.creator : 'Openverse';
      const license = typeof item.license === 'string' ? `CC ${item.license.toUpperCase()}` : '';
      if (!url || width < 800 || height < 450 || /\.(svg|gif)(?:$|\?)/i.test(url)) return [];
      return [{
        title,
        url,
        mime: 'image/jpeg',
        width,
        height,
        credit: [creator, license].filter(Boolean).join(' · '),
        source: 'openverse' as const,
        description: title,
        categories: '',
        assessments: '',
        distanceKm: null,
      }];
    });
  } catch {
    return [];
  }
}

function scoreCandidate(
  candidate: Candidate,
  peak: PeakSeed,
  duplicateName: boolean,
  catalogPeakNames: string[],
): number {
  const titleNorm = normalized(candidate.title);
  const fullNorm = normalized(`${candidate.title} ${candidate.description} ${candidate.categories}`);
  const peakTerms = terms(peak.name);
  const rangeTerms = terms(peak.mountain_range.replace(/\s*\([^)]*\)/g, ''));

  if (REJECT_PATTERN.test(titleNorm)) return -1;
  if (REJECT_PATTERN.test(normalized(candidate.description)) && candidate.source !== 'wikidata-p18') return -1;

  // Strongly reject tall portrait photos for horizontal hero banners/cards.
  const ratio = candidate.width / Math.max(1, candidate.height);
  if (ratio < 1.05 || ratio > 3.2) return -1;

  const peakInTitle = peakTerms.length > 0 && peakTerms.every((term) => titleNorm.includes(term));
  const peakInFull = peakTerms.length > 0 && peakTerms.every((term) => fullNorm.includes(term));
  const rangeMatched = rangeTerms.length > 0 && rangeTerms.some((term) => fullNorm.includes(term));

  // Verify identity: geo-verified sources (Wikidata P18, verified Commons category, nearby geosearch)
  // are trusted geographically; search-only sources require strict name + range verification.
  if (candidate.source === 'commons-search' || candidate.source === 'openverse') {
    if (!peakInTitle && !peakInFull) return -1;
    if (duplicateName && !(rangeTerms.length > 0 && rangeTerms.every((term) => fullNorm.includes(term)))) return -1;
    if (!rangeMatched) return -1;
  } else if (candidate.source === 'commons-geosearch') {
    if (candidate.distanceKm !== null && candidate.distanceKm > 2.5) return -1;
    if (!peakInFull && !rangeMatched) return -1;
  }

  // Reject if title clearly belongs to a different catalog peak.
  if (!peakInTitle && candidate.source !== 'wikidata-p18') {
    const mentionsOtherPeak = catalogPeakNames.some((otherName) => {
      if (normalized(otherName) === normalized(peak.name)) return false;
      const otherTerms = terms(otherName);
      return otherTerms.length > 0 && otherTerms.every((term) => titleNorm.includes(term));
    });
    if (mentionsOtherPeak) return -1;
  }

  let score = 0;
  if (candidate.source === 'wikidata-p18') score += 26;
  else if (candidate.source === 'commons-category') score += 22;
  else if (candidate.source === 'commons-geosearch') score += 14;
  else if (candidate.source === 'commons-search') score += 10;
  else score += 6;

  if (peakInTitle) score += 12;
  else if (peakInFull) score += 6;

  if (rangeMatched) score += 4;
  if (SCENIC_BONUS_PATTERN.test(titleNorm) || SCENIC_BONUS_PATTERN.test(normalized(candidate.description))) score += 5;
  if (/featured|quality|valued/i.test(candidate.assessments)) score += 10;

  // Aesthetic landscape ratio (1.33 to 1.9 is ideal for 16:9 / 3:2 hero cards)
  if (ratio >= 1.3 && ratio <= 1.95) score += 6;
  else if (ratio > 1.95 && ratio <= 2.4) score += 2;

  if (candidate.width >= 1200 && candidate.height >= 700) score += 5;
  else if (candidate.width >= 1000 && candidate.height >= 600) score += 3;

  if (candidate.mime === 'image/jpeg' || candidate.mime === 'image/webp') score += 2;
  if (candidate.distanceKm !== null && candidate.distanceKm <= 1.5) score += 4;

  // Mild penalty for generic winter/fog/sign words in filename if scenic alternatives exist
  if (/cross|kriz|vysielac|tower|chata|hut|sedlo/i.test(titleNorm) && !/pohlad|pohled|view|panorama/i.test(titleNorm)) {
    score -= 4;
  }

  return score;
}

async function verifyImageReachable(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return true;
    if (response.status === 405) {
      const getRes = await fetch(url, {
        method: 'GET',
        headers: { 'User-Agent': USER_AGENT, Range: 'bytes=0-1024' },
        signal: AbortSignal.timeout(10_000),
      });
      return getRes.ok;
    }
    return false;
  } catch {
    return false;
  }
}

async function findBestHeroPhoto(
  peak: PeakSeed,
  duplicateName: boolean,
  catalogPeakNames: string[],
): Promise<Candidate | null> {
  const collected: Candidate[] = [];
  const seenUrls = new Set<string>();
  const addUnique = (items: Candidate[]) => {
    for (const item of items) {
      if (!seenUrls.has(item.url)) {
        seenUrls.add(item.url);
        collected.push(item);
      }
    }
  };

  // 1. Geo-verified Wikipedia + Wikidata P18 + Commons Category
  const wiki = await resolveGeoVerifiedWikidata(peak);
  if (DEBUG) console.log(`  Wikidata for ${peak.name}: qid=${wiki.qid}, p18=${wiki.p18File}, cat=${wiki.commonsCategory}, pageImages=${wiki.pageImages.join(',')}`);

  const leadFiles = [wiki.p18File, ...wiki.pageImages].filter((f): f is string => Boolean(f));
  if (leadFiles.length > 0) {
    addUnique(await fetchCommonsFilesByTitles(leadFiles, 'wikidata-p18', peak));
    await delay(250);
  }
  if (wiki.commonsCategory) {
    addUnique(await fetchCommonsCategoryCandidates(wiki.commonsCategory, peak));
    await delay(250);
  }

  // 2. Commons geosearch around exact peak coordinates
  addUnique(await fetchCommonsGeosearchCandidates(peak, 2500));
  await delay(250);

  // 3. Commons text search with clean mountain range name
  const cleanRange = peak.mountain_range.replace(/\s*\([^)]*\)/g, '').trim();
  const searchQueries = [`"${peak.name}" "${cleanRange}"`, `"${peak.name}"`];
  for (const query of searchQueries) {
    if (collected.length >= 12) break;
    addUnique(await fetchCommonsSearchCandidates(query, peak));
    await delay(300);
  }

  // 4. Openverse fallback if Commons yielded few/no strong candidates
  let ranked = collected
    .map((candidate) => ({ candidate, score: scoreCandidate(candidate, peak, duplicateName, catalogPeakNames) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  if (ranked.length === 0 || ranked[0].score < 22) {
    const openverse = await fetchOpenverseCandidates(peak);
    addUnique(openverse);
    ranked = collected
      .map((candidate) => ({ candidate, score: scoreCandidate(candidate, peak, duplicateName, catalogPeakNames) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);
  }

  if (DEBUG) {
    console.log(`  Top candidates for ${peak.name}:`);
    for (const entry of ranked.slice(0, 5)) {
      console.log(`    [${entry.score}] (${entry.candidate.source}) ${entry.candidate.width}x${entry.candidate.height} ${entry.candidate.title}`);
    }
  }

  for (const entry of ranked.slice(0, 5)) {
    if (await verifyImageReachable(entry.candidate.url)) {
      return entry.candidate;
    }
  }
  return null;
}

function captionFor(peak: PeakSeed): string {
  return `Pohľad na vrch ${peak.name} v pohorí ${peak.mountain_range}.`;
}

async function main(): Promise<void> {
  const raw = await readFile(SEED_FILE, 'utf8');
  const peaks: unknown = JSON.parse(raw);
  if (!Array.isArray(peaks)) throw new Error('peaks-seed.json must contain a JSON array');

  const nameFrequency = new Map<string, number>();
  const catalogPeakNames: string[] = [];
  for (const rawPeak of peaks) {
    if (!isRecord(rawPeak) || typeof rawPeak.name !== 'string') continue;
    catalogPeakNames.push(rawPeak.name);
    const key = normalized(rawPeak.name);
    nameFrequency.set(key, (nameFrequency.get(key) ?? 0) + 1);
  }

  const missing: string[] = [];
  let found = 0;
  let skipped = 0;
  let processed = 0;

  for (const rawPeak of peaks) {
    if (
      !isRecord(rawPeak) ||
      typeof rawPeak.slug !== 'string' ||
      typeof rawPeak.name !== 'string' ||
      typeof rawPeak.mountain_range !== 'string' ||
      typeof rawPeak.latitude !== 'number' ||
      typeof rawPeak.longitude !== 'number'
    ) continue;

    if (ONLY_SLUGS && !ONLY_SLUGS.has(rawPeak.slug)) continue;
    if (processed >= PROCESS_LIMIT) break;
    const peak = rawPeak as unknown as PeakSeed;
    processed += 1;

    if (!FORCE && !ONLY_SLUGS && typeof peak.hero_image_url === 'string' && peak.hero_image_url.trim()) {
      skipped += 1;
      continue;
    }

    try {
      const duplicate = (nameFrequency.get(normalized(peak.name)) ?? 0) > 1;
      const image = await findBestHeroPhoto(peak, duplicate, catalogPeakNames);
      if (!image) {
        missing.push(`${peak.slug} — ${peak.name} (${peak.mountain_range})`);
        console.log(`Bez vhodnej fotky: ${peak.name} (${peak.mountain_range})`);
      } else {
        peak.hero_image_url = image.url;
        peak.hero_image_credit = image.credit;
        peak.hero_image_caption = captionFor(peak);
        found += 1;
        console.log(`Nájdená fotka [${image.source}]: ${peak.name} — ${image.title} (${image.width}x${image.height})`);
        if (!DRY_RUN && found % 20 === 0) {
          await writeFile(SEED_FILE, `${JSON.stringify(peaks, null, 2)}\n`, 'utf8');
        }
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      missing.push(`${peak.slug} — ${peak.name} (${peak.mountain_range}; chyba: ${message})`);
      console.error(`Chyba pri ${peak.name}: ${message}`);
    }
    await delay(450);
  }

  if (!DRY_RUN) {
    await writeFile(SEED_FILE, `${JSON.stringify(peaks, null, 2)}\n`, 'utf8');
  }
  console.log(`\nSúhrn: ${found} fotografií nájdených, ${skipped} existujúcich zachovaných, ${missing.length} bez vhodnej fotografie.`);
  if (missing.length > 0) {
    console.log('Vrcholy bez fotky:');
    missing.forEach((name) => console.log(`- ${name}`));
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
