/** Finds licensed, mountain-relevant images on Wikimedia Commons for the seed catalog. */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

type JsonRecord = Record<string, unknown>;
interface PeakSeed {
  slug: string;
  name: string;
  mountain_range: string;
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
  metadata: JsonRecord;
}
const SEED_FILE = fileURLToPath(new URL('../src/data/peaks-seed.json', import.meta.url));
const API_URL = 'https://commons.wikimedia.org/w/api.php';
const USER_AGENT = 'TuristickyPanel/1.0 (https://github.com/MatejRagan/turisticky-panel)';
const DELAY_MS = 3_000;
const FORCE = process.argv.includes('--force');
const DEBUG = process.argv.includes('--debug');
const LIMIT_ARGUMENT = process.argv.find((argument) => argument.startsWith('--limit='));
const PROCESS_LIMIT = LIMIT_ARGUMENT ? Number(LIMIT_ARGUMENT.slice('--limit='.length)) : Number.POSITIVE_INFINITY;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function cleanHtml(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
    .replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, ' ').trim();
}
function field(metadata: JsonRecord, key: string): string {
  const value = metadata[key];
  return isRecord(value) ? cleanHtml(value.value) : '';
}
function normalized(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('sk');
}
function terms(value: string): string[] {
  return normalized(value).split(/[^a-z0-9]+/).filter((term) => term.length > 2);
}
function scoreCandidate(candidate: Candidate, peak: PeakSeed, duplicateName: boolean, catalogPeakNames: string[]): number {
  const titleAndMetadata = normalized([candidate.title, ...Object.values(candidate.metadata).flatMap((item) => isRecord(item) && typeof item.value === 'string' ? [cleanHtml(item.value)] : [])].join(' '));
  const title = normalized(candidate.title);
  const descriptiveName = normalized([field(candidate.metadata, 'ObjectName'), field(candidate.metadata, 'ImageDescription')].join(' '));
  const peakTerms = terms(peak.name).filter((term) => !['vrch', 'stit', 'kopec'].includes(term));
  const rangeTerms = terms(peak.mountain_range).filter((term) => !['pohorie'].includes(term));
  const peakInTitle = peakTerms.length > 0 && peakTerms.every((term) => title.includes(term));
  if (peakTerms.length === 0 || (!peakInTitle && !peakTerms.every((term) => descriptiveName.includes(term)))) return -1;
  if (!peakInTitle && catalogPeakNames.some((name) => {
    const otherTerms = terms(name).filter((term) => !['vrch', 'stit', 'kopec'].includes(term));
    return normalized(name) !== normalized(peak.name) && otherTerms.length > 0 && otherTerms.every((term) => title.includes(term));
  })) return -1;
  const rangeMatched = duplicateName
    ? rangeTerms.length > 0 && rangeTerms.every((term) => titleAndMetadata.includes(term))
    : rangeTerms.some((term) => titleAndMetadata.includes(term));
  if (!rangeMatched) return -1;
  let score = 0;
  if (peakTerms.every((term) => title.includes(term))) score += 12;
  else score += peakTerms.length * 3;
  score += rangeTerms.filter((term) => titleAndMetadata.includes(term)).length * 3;
  if (/panorama|panoramic|view|pohlad|vyhlad|summit|vrchol/i.test(candidate.title)) score += 2;
  if (candidate.width >= 1200 && candidate.height >= 700) score += 3;
  if (candidate.mime === 'image/jpeg' || candidate.mime === 'image/webp') score += 1;
  if (/map|logo|icon|coat.of.arms|locator|relief|hotel|arena|areal|stadion|ski.center|tunel|portal|zjazdov|snez|snowmaking|ski.slope/i.test(candidate.title)) return -1;
  return score;
}
function readCandidates(body: unknown): Candidate[] {
  if (!isRecord(body) || !isRecord(body.query) || (!isRecord(body.query.pages) && !Array.isArray(body.query.pages))) return [];
  return Object.values(body.query.pages).flatMap((rawPage) => {
    if (!isRecord(rawPage)) return [];
    const title = typeof rawPage.title === 'string' ? rawPage.title : '';
    const imageInfo = Array.isArray(rawPage.imageinfo) && isRecord(rawPage.imageinfo[0]) ? rawPage.imageinfo[0] : null;
    if (!imageInfo) return [];
    const metadata = isRecord(imageInfo.extmetadata) ? imageInfo.extmetadata : {};
    const mime = typeof imageInfo.thumbmime === 'string' ? imageInfo.thumbmime : typeof imageInfo.mime === 'string' ? imageInfo.mime : '';
    const url = typeof imageInfo.thumburl === 'string' ? imageInfo.thumburl : '';
    const width = typeof imageInfo.thumbwidth === 'number' ? imageInfo.thumbwidth : typeof imageInfo.width === 'number' ? imageInfo.width : 0;
    const height = typeof imageInfo.thumbheight === 'number' ? imageInfo.thumbheight : typeof imageInfo.height === 'number' ? imageInfo.height : 0;
    if (!url || !mime.startsWith('image/') || mime === 'image/svg+xml' || /\.svg(?:$|\?)/i.test(url)) return [];
    if (width < 700 || height < 400 || /\.gif(?:$|\?)/i.test(url)) return [];
    return [{ title, url, mime, width, height, metadata }];
  });
}
async function requestPeak(peak: PeakSeed, duplicateName: boolean, catalogPeakNames: string[]): Promise<Candidate | null> {
  const search = `"${peak.name}" "${peak.mountain_range}"`;
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', generator: 'search',
    gsrsearch: search, gsrnamespace: '6', gsrlimit: '25',
    prop: 'pageimages|imageinfo', piprop: 'thumbnail', pithumbsize: '1200',
    iiprop: 'extmetadata|url|mime', iiurlwidth: '1200',
  });
  let response: Response | null = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    response = await fetch(`${API_URL}?${params.toString()}`, { headers: { 'User-Agent': USER_AGENT } });
    if (response.status !== 429) break;
    if (attempt === 4) throw new Error('Wikimedia Commons rate limit persisted after retries (HTTP 429)');
    const retryAfter = Number(response.headers.get('retry-after'));
    const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1_000 : 20_000 * (attempt + 1);
    console.warn(`Wikimedia Commons rate limit; waiting ${Math.ceil(wait / 1_000)}s before retry.`);
    await delay(wait);
  }
  if (!response?.ok) throw new Error(`Wikimedia Commons returned HTTP ${response?.status ?? 'unknown'}`);
  const body: unknown = await response.json();
  if (DEBUG) console.log(`Commons response for ${peak.name}: ${JSON.stringify(body).slice(0, 3_000)}`);
  const candidates = readCandidates(body)
    .map((candidate) => ({ candidate, score: scoreCandidate(candidate, peak, duplicateName, catalogPeakNames) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  return candidates[0]?.candidate ?? null;
}
function creditFor(candidate: Candidate): string | null {
  const artist = field(candidate.metadata, 'Artist') || field(candidate.metadata, 'Credit') || field(candidate.metadata, 'Attribution') || 'Autor neuveden';
  const license = field(candidate.metadata, 'LicenseShortName');
  const parts = [artist, license].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}
function captionFor(peak: PeakSeed): string {
  return `Pohľad na vrch ${peak.name} v pohorí ${peak.mountain_range}.`;
}
function delay(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function main(): Promise<void> {
  const raw = await readFile(SEED_FILE, 'utf8');
  const peaks: unknown = JSON.parse(raw);
  if (!Array.isArray(peaks)) throw new Error('peaks-seed.json must contain a JSON array');
  const missing: string[] = [];
  const nameFrequency = new Map<string, number>();
  const catalogPeakNames: string[] = [];
  for (const rawPeak of peaks) {
    if (!isRecord(rawPeak) || typeof rawPeak.name !== 'string') continue;
    catalogPeakNames.push(rawPeak.name);
    const key = normalized(rawPeak.name);
    nameFrequency.set(key, (nameFrequency.get(key) ?? 0) + 1);
  }
  let found = 0;
  let skipped = 0;
  let processed = 0;
  for (const rawPeak of peaks) {
    if (!isRecord(rawPeak) || typeof rawPeak.slug !== 'string' || typeof rawPeak.name !== 'string' || typeof rawPeak.mountain_range !== 'string') continue;
    if (processed >= PROCESS_LIMIT) break;
    const peak = rawPeak as unknown as PeakSeed;
    processed += 1;
    if (!FORCE && typeof peak.hero_image_url === 'string' && peak.hero_image_url.trim()) {
      skipped += 1;
      continue;
    }
    try {
      const image = await requestPeak(peak, (nameFrequency.get(normalized(peak.name)) ?? 0) > 1, catalogPeakNames);
      if (!image) {
        missing.push(`${peak.name} (${peak.mountain_range})`);
        console.log(`Bez vhodnej fotky: ${peak.name}`);
      } else {
        peak.hero_image_url = image.url;
        peak.hero_image_credit = creditFor(image);
        peak.hero_image_caption = captionFor(peak);
        found += 1;
        console.log(`Nájdená fotka: ${peak.name} — ${image.title}`);
      }
    } catch (error: unknown) {
      missing.push(`${peak.name} (${peak.mountain_range}; chyba: ${error instanceof Error ? error.message : String(error)})`);
      console.error(`Chyba pri ${peak.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
    await delay(DELAY_MS);
  }
  await writeFile(SEED_FILE, `${JSON.stringify(peaks, null, 2)}\n`, 'utf8');
  console.log(`\nSúhrn Wikimedia Commons: ${found} fotografií nájdených, ${skipped} existujúcich fotografií zachovaných, ${missing.length} bez vhodnej fotografie.`);
  if (missing.length > 0) {
    console.log('Vrcholy bez fotky:');
    missing.forEach((name) => console.log(`- ${name}`));
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
