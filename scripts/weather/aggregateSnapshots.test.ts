import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildPoints,
  buildSnapshots,
  combinedInversion,
  computeAgreement,
  dailyExtremes,
  dailyMeans,
  emptyProfileBody,
  parseCoreBatch,
  retentionCutoffs,
  splitPeakBatches,
} from './aggregateSnapshots';
import type { DayValues, ModelDayResult, ModelId, PeakRef } from './types';

const samplePeak: PeakRef = {
  id: 'peak-krivan',
  slug: 'krivan',
  latitude: 49.1627,
  longitude: 19.9999,
  peak_elevation_m: 2495,
  valley_elevation_m: 1140,
  valley_lat: 49.1234,
  valley_lon: 19.9876,
};

function makeDayValues(overrides: Partial<DayValues> = {}): DayValues {
  return {
    temp_peak_day: -2,
    temp_valley_day: 4,
    wind_peak_day: 25,
    gust_peak_day: 40,
    wind_valley_day: 10,
    gust_valley_day: 18,
    temp_peak_max: 0,
    temp_peak_min: -5,
    temp_valley_max: 6,
    temp_valley_min: 1,
    wind_max: 30,
    gust_max: 45,
    precip: 1,
    snow: 0,
    cloud: 40,
    atmosphere: null,
    ...overrides,
  };
}

describe('syncWeather aggregateSnapshots', () => {
  it('builds valley points using valley_lat/valley_lon when available and falls back to peak coords', () => {
    const withoutValley: PeakRef = { ...samplePeak, slug: 'fallback', valley_lat: null, valley_lon: null };
    const points = buildPoints([samplePeak, withoutValley]);
    assert.equal(points.length, 4);
    assert.equal(points[0].elevation, 2495);
    assert.equal(points[1].peak.latitude, 49.1234);
    assert.equal(points[1].peak.longitude, 19.9876);
    assert.equal(points[1].elevation, 1140);
    assert.equal(points[3].peak.latitude, 49.1627);
  });

  it('splits peaks into batches respecting POINTS_PER_BATCH (2 points per peak)', () => {
    const peaks = Array.from({ length: 25 }, (_, i) => ({ ...samplePeak, id: `p-${i}`, slug: `p-${i}` }));
    const batches = splitPeakBatches(peaks, 24);
    assert.equal(batches.length, 3);
    assert.equal(batches[0].length, 12);
    assert.equal(batches[2].length, 1);
  });

  it('aggregates daytime 08:00-16:00 means and extremes accurately', () => {
    const times = [
      '2026-12-05T07:00',
      '2026-12-05T08:00',
      '2026-12-05T12:00',
      '2026-12-05T16:00',
      '2026-12-05T17:00',
    ];
    const temps = [-10, 0, 6, 3, -8];
    const winds = [90, 20, 42, 30, 80];
    assert.equal(dailyMeans(times, temps, 8, 16).get('2026-12-05'), 3);
    assert.equal(dailyExtremes(times, winds, 8, 16).get('2026-12-05'), 42);
  });

  it('computes high agreement when models match and low agreement when they diverge', () => {
    assert.equal(computeAgreement([makeDayValues()]), null);
    assert.equal(computeAgreement([makeDayValues(), makeDayValues()]), 100);
    const diverged = computeAgreement([
      makeDayValues({ precip: 0, wind_max: 10, temp_peak_max: 8, snow: 0, gust_max: 15, cloud: 10 }),
      makeDayValues({ precip: 20, wind_max: 70, temp_peak_max: -5, snow: 15, gust_max: 95, cloud: 100 }),
    ]);
    assert.equal(diverged, 0);
  });

  it('marks cloudPosition uncertain and caps confidence at 40 when ICON and ECMWF disagree', () => {
    const results: ModelDayResult[] = [
      {
        model: 'icon_seamless',
        values: makeDayValues(),
        inversion: { tempInversion: true, cloudPosition: 'above_clouds', confidence: 85 },
      },
      {
        model: 'ecmwf_ifs025',
        values: makeDayValues(),
        inversion: { tempInversion: true, cloudPosition: 'in_clouds', confidence: 80 },
      },
    ];
    const combined = combinedInversion(results);
    assert.equal(combined.tempInversion, true);
    assert.equal(combined.cloudPosition, 'uncertain');
    assert.equal(combined.confidence, 40);
  });

  it('parses core Open-Meteo batch responses and builds averaged weather snapshots', () => {
    const coreBody = [
      {
        daily: {
          time: ['2026-12-05'],
          temperature_2m_max: [1],
          temperature_2m_min: [-4],
          wind_speed_10m_max: [32],
          wind_gusts_10m_max: [48],
          precipitation_sum: [0.4],
          snowfall_sum: [0],
        },
        hourly: {
          time: ['2026-12-05T08:00', '2026-12-05T12:00', '2026-12-05T16:00'],
          temperature_2m: [-2, 0, -1],
          wind_speed_10m: [20, 32, 24],
          wind_gusts_10m: [35, 48, 38],
          cloud_cover: [20, 40, 30],
        },
      },
      {
        daily: {
          time: ['2026-12-05'],
          temperature_2m_max: [6],
          temperature_2m_min: [1],
          wind_speed_10m_max: [14],
          wind_gusts_10m_max: [22],
          precipitation_sum: [0.4],
          snowfall_sum: [0],
        },
        hourly: {
          time: ['2026-12-05T08:00', '2026-12-05T12:00', '2026-12-05T16:00'],
          temperature_2m: [3, 6, 3],
          wind_speed_10m: [10, 14, 12],
          wind_gusts_10m: [18, 22, 20],
          cloud_cover: [60, 70, 50],
        },
      },
    ];
    const parsed = parseCoreBatch([samplePeak], 'icon_seamless', coreBody, emptyProfileBody(2));
    const day = parsed.get('krivan')?.get('2026-12-05');
    assert.ok(day);
    assert.equal(day.temp_peak_day, -1);
    assert.equal(day.temp_valley_day, 4);
    assert.equal(day.wind_peak_day, 32);

    const modelValues = new Map<ModelId, Map<string, DayValues>>([
      ['icon_seamless', new Map([['2026-12-05', day]])],
      ['ecmwf_ifs025', new Map([['2026-12-05', makeDayValues({ temp_peak_day: 1, temp_peak_max: 3 })]])],
    ]);
    const snapshots = buildSnapshots(samplePeak, modelValues, '2026-12-05T06:00:00Z');
    assert.equal(snapshots.length, 1);
    assert.equal(snapshots[0].temp_peak_day_c, 0);
    assert.deepEqual(snapshots[0].source_models, ['icon_seamless', 'ecmwf_ifs025']);
    assert.ok(typeof snapshots[0].model_agreement_index === 'number' && snapshots[0].model_agreement_index > 0);
  });

  it('computes retention cutoff dates for weather_snapshots and sync_runs', () => {
    const cutoffs = retentionCutoffs(new Date('2026-12-15T12:00:00Z'), 14, 60);
    assert.equal(cutoffs.snapshotDateBefore, '2026-12-01');
    assert.equal(cutoffs.syncRunStartedBefore, '2026-10-16T12:00:00.000Z');
  });
});
