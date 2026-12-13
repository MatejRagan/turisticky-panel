import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PeakRow } from '../types/database';
import { parsePhotoMetadata } from './imageUploadService';
import { toPeakFeatureCollection } from './mapGeoService';
import { parseModelDetails } from './modelDetailService';
import { normalizePeakSearchText, searchPeaks } from './peakSearchService';
import { extractPeakFunFacts, formatTemperature, formatTempRange, formatWindPair } from './presentationUtils';
import { getSelectableDates, parseSelection, toSearch } from './selectionService';
import { TtlCache } from './ttlCache';
import peaks from '../data/peaks-seed.json';
import { computeIntroFrame, getIntroScenes, INTRO_DURATION_MS, INTRO_SCENE_SLUGS } from './introSequenceService';

function samplePeak(overrides: Partial<PeakRow> = {}): PeakRow {
  return {
    id: 'peak-1',
    slug: 'krivan',
    name: 'Kriváň',
    mountain_range: 'Vysoké Tatry',
    region: 'Prešovský kraj',
    exposure_tier: 'alpine',
    peak_elevation_m: 2495,
    valley_elevation_m: 1140,
    valley_lat: 49.12,
    valley_lon: 19.98,
    latitude: 49.1627,
    longitude: 19.9999,
    starting_point_name: 'Tri studničky',
    trailhead_name: null,
    trailhead_lat: null,
    trailhead_lon: null,
    ascent_minutes: 255,
    descent_minutes: 195,
    distance_km: 14.5,
    seasonal_closure_start: '11-01',
    seasonal_closure_end: '05-31',
    seasonal_closure_note: null,
    temporary_closure_note: null,
    hero_image_url: null,
    hero_image_credit: null,
    hero_image_caption: null,
    fun_facts: [],
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('peakSearchService', () => {
  const peaks = [
    samplePeak({ id: '1', slug: 'krivan', name: 'Kriváň', mountain_range: 'Vysoké Tatry', region: 'Liptov' }),
    samplePeak({ id: '2', slug: 'velky-rozsutec', name: 'Veľký Rozsutec', mountain_range: 'Malá Fatra', region: 'Žilinský kraj' }),
    samplePeak({ id: '3', slug: 'ostry-rohac', name: 'Ostrý Roháč', mountain_range: 'Západné Tatry', region: 'Orava' }),
  ];

  it('normalizes Slovak diacritics and case', () => {
    assert.equal(normalizePeakSearchText('  Veľký Kriváň — Ďumbier '), 'velky krivan — dumbier');
  });

  it('matches multi-term queries across name, mountain range, and region without diacritics', () => {
    assert.deepEqual(searchPeaks(peaks, 'krivan').map((p) => p.slug), ['krivan']);
    assert.deepEqual(searchPeaks(peaks, 'rohac orava').map((p) => p.slug), ['ostry-rohac']);
    assert.deepEqual(searchPeaks(peaks, 'mala fatra').map((p) => p.slug), ['velky-rozsutec']);
    assert.deepEqual(searchPeaks(peaks, '   '), []);
  });
});

describe('selectionService', () => {
  it('generates a 7-day forecast window and round-trips URL query params', () => {
    const dates = getSelectableDates(new Date('2026-12-05T10:00:00Z'));
    assert.equal(dates.length, 7);
    assert.equal(dates[0], '2026-12-05');
    assert.equal(dates[6], '2026-12-11');

    const query = toSearch({ peakSlug: 'krivan', date: '2026-12-07' });
    assert.equal(query, '?vrch=krivan&datum=2026-12-07');
    assert.deepEqual(parseSelection(query, dates, '2026-12-05'), { peakSlug: 'krivan', date: '2026-12-07' });
  });

  it('falls back to defaultDate when query date is outside the forecast window', () => {
    const dates = getSelectableDates(new Date('2026-12-05T10:00:00Z'));
    assert.deepEqual(parseSelection('?vrch=rysy&datum=2026-01-01', dates, '2026-12-06'), {
      peakSlug: 'rysy',
      date: '2026-12-06',
    });
  });
});

describe('modelDetailService', () => {
  it('parses known weather models and tolerates missing/non-numeric fields', () => {
    const details = parseModelDetails({
      models: {
        icon_seamless: { temp_peak_min: -3, temp_peak_max: 2, wind_max: 25, precip: 0 },
        ecmwf_ifs025: { temp_peak_max: 3, precip: 'invalid' },
        invalid_entry: null,
      },
    });
    assert.equal(details.length, 2);
    assert.equal(details[0].name, 'ICON');
    assert.equal(details[0].values.temp_peak_max, 2);
    assert.equal(details[0].values.snow, null);
    assert.equal(details[1].name, 'ECMWF');
    assert.equal(details[1].values.precip, null);
  });

  it('returns an empty list for null or malformed payloads', () => {
    assert.deepEqual(parseModelDetails(null), []);
    assert.deepEqual(parseModelDetails({ models: 'broken' }), []);
  });
});

describe('mapGeoService', () => {
  it('converts peaks with decisions to GeoJSON-like features with [lon, lat] coordinates', () => {
    const peak = samplePeak();
    const decisions = new Map([
      [peak.id, { status: 'green' as const, reasons: ['OK'], recommendedGear: [] }],
    ]);
    const collection = toPeakFeatureCollection([peak, samplePeak({ id: 'missing' })], decisions);
    assert.equal(collection.features.length, 1);
    assert.deepEqual(collection.features[0].geometry.coordinates, [19.9999, 49.1627]);
    assert.equal(collection.features[0].properties.slug, 'krivan');
  });
});

describe('imageUploadService.parsePhotoMetadata', () => {
  it('extracts EXIF date, timezone offset, and valid GPS coordinates', () => {
    const parsed = parsePhotoMetadata({
      DateTimeOriginal: '2026:12:05 11:30:15',
      OffsetTimeOriginal: '+0100',
      latitude: 49.1627,
      longitude: 19.9999,
    });
    assert.deepEqual(parsed, {
      takenAt: '2026-12-05',
      takenAtExact: '2026-12-05T11:30:15+01:00',
      latitude: 49.1627,
      longitude: 19.9999,
    });
  });

  it('rejects out-of-range GPS and handles missing timezone offset gracefully', () => {
    const parsed = parsePhotoMetadata({
      CreateDate: new Date(2026, 5, 15, 8, 5, 0),
      latitude: 120,
      longitude: 19.99,
    });
    assert.deepEqual(parsed, {
      takenAt: '2026-06-15',
      takenAtExact: null,
      latitude: null,
      longitude: null,
    });
  });
});

describe('TtlCache', () => {
  it('returns cached values within TTL, expires afterwards, and deduplicates concurrent loads', async () => {
    const cache = new TtlCache<string, number>(1_000);
    let calls = 0;
    const loader = async () => {
      calls += 1;
      await Promise.resolve();
      return calls * 10;
    };

    const [a, b] = await Promise.all([cache.getOrLoad('k', loader, 100), cache.getOrLoad('k', loader, 100)]);
    assert.equal(a, 10);
    assert.equal(b, 10);
    assert.equal(calls, 1);

    cache.set('k', 42, 1_000);
    assert.equal(cache.get('k', 1_500), 42);
    assert.equal(cache.get('k', 2_000), undefined);
  });
});

describe('presentationUtils', () => {
  it('formats temperatures, ranges, wind pairs, and extracts valid fun_facts', () => {
    assert.equal(formatTemperature(null), '–°');
    assert.equal(formatTemperature(null, '–'), '–');
    assert.equal(formatTempRange(-3.4, 2.6), '-3° / 3°');
    assert.equal(formatWindPair(null, null), null);
    assert.equal(formatWindPair(22.4, 41.6), '22 / 42 km/h');
    assert.deepEqual(
      extractPeakFunFacts([{ title: 'Fakt 1', text: 'Popis' }, { title: 123, text: 'Bad' }, null]),
      [{ title: 'Fakt 1', text: 'Popis' }],
    );
  });
});

describe('introSequenceService', () => {
  it('uses six west-to-east real peak photos and crossfades scenes before the cloud dissolve', () => {
    const scenes = getIntroScenes(peaks);
    assert.deepEqual(scenes.map((scene) => scene.slug), INTRO_SCENE_SLUGS);
    assert.equal(scenes.length, 6);
    assert.ok(scenes.every((scene) => scene.imageUrl.startsWith('https://')));
    assert.equal(INTRO_DURATION_MS, 10_800);

    const opening = computeIntroFrame(700);
    assert.ok(opening.sceneOpacities[0]! > 0.5);
    assert.equal(opening.finished, false);

    const overlap = computeIntroFrame(2_100);
    assert.ok(overlap.sceneOpacities[0]! > 0);
    assert.ok(overlap.sceneOpacities[1]! > 0);

    const clouds = computeIntroFrame(9_700);
    assert.ok(clouds.cloudOpacity > 0.5);
    assert.equal(clouds.finished, false);

    const end = computeIntroFrame(INTRO_DURATION_MS);
    assert.equal(end.finished, true);
    assert.equal(end.sceneOpacities.at(-1), 0);
  });
});
