import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ClosureResult } from '../types/domain';
import { evaluatePeakCondition, getDefaultForecastDate } from './decisionEngine';

const now = new Date('2026-12-05T10:00:00Z');
const weather = {
  fetched_at: now.toISOString(),
  temp_peak_min_c: 4,
  temp_peak_max_c: 7,
  temp_peak_day_c: null,
  wind_peak_day_kmh: null,
  gust_peak_day_kmh: null,
  wind_speed_max_kmh: 30,
  wind_gust_max_kmh: 40,
  precipitation_mm: 0,
  snowfall_cm: 0,
  cloud_position: 'clear' as const,
};
const open: ClosureResult = { status: 'open', nextClosureFrom: '2027-01-01' };

describe('decisionEngine', () => {
  it('applies exposure-specific wind thresholds', () => {
    const forest = evaluatePeakCondition({ exposure_tier: 'forest' }, weather, open, 1, now);
    const alpine = evaluatePeakCondition({ exposure_tier: 'alpine' }, weather, open, 1, now);
    assert.equal(forest.status, 'green');
    assert.equal(alpine.status, 'orange');
  });

  it('prioritizes seasonal closures over weather', () => {
    const closure: ClosureResult = { status: 'closed', closedFrom: '2026-12-01', closedUntil: '2027-05-31' };
    assert.equal(evaluatePeakCondition({ exposure_tier: 'ridge' }, weather, closure, 1, now).status, 'closed');
  });

  it('recommends winter gear without downgrading calm winter weather', () => {
    const winter = { ...weather, temp_peak_min_c: -5, temp_peak_max_c: -3 };
    const result = evaluatePeakCondition({ exposure_tier: 'ridge' }, winter, open, 1, now);
    assert.equal(result.status, 'green');
    assert.ok(result.recommendedGear.some((item) => item.includes('mačky')));
    assert.ok(result.recommendedGear.some((item) => item.includes('čiapka')));

    const forest = evaluatePeakCondition({ exposure_tier: 'forest' }, winter, open, 1, now);
    assert.ok(forest.recommendedGear.some((item) => item.includes('nesmeky')));
    assert.equal(evaluatePeakCondition({ exposure_tier: 'ridge' }, winter, open, null, now).status, 'green');
  });

  it('does not downgrade status when photo report is missing', () => {
    assert.equal(evaluatePeakCondition({ exposure_tier: 'forest' }, weather, open, null, now).status, 'green');
  });

  it('returns unknown for missing, stale, or incomplete weather', () => {
    assert.equal(evaluatePeakCondition({ exposure_tier: 'ridge' }, null, open, 0, now).status, 'unknown');
    const stale = { ...weather, fetched_at: '2026-12-04T21:59:59Z' };
    assert.equal(evaluatePeakCondition({ exposure_tier: 'ridge' }, stale, open, 0, now).status, 'unknown');
    const incomplete = { ...weather, precipitation_mm: null };
    assert.equal(evaluatePeakCondition({ exposure_tier: 'ridge' }, incomplete, open, 0, now).status, 'unknown');
  });

  it('escalates to red on heavy rain or extreme windchill', () => {
    const heavyRain = { ...weather, precipitation_mm: 18 };
    assert.equal(evaluatePeakCondition({ exposure_tier: 'forest' }, heavyRain, open, 1, now).status, 'red');

    const extremeChill = { ...weather, temp_peak_day_c: -10, wind_peak_day_kmh: 35 };
    assert.equal(evaluatePeakCondition({ exposure_tier: 'forest' }, extremeChill, open, 1, now).status, 'red');
  });

  it('selects today before 15:00 CET and tomorrow from 15:00 onward', () => {
    assert.equal(getDefaultForecastDate(new Date('2026-12-05T13:59:00Z')), '2026-12-05');
    assert.equal(getDefaultForecastDate(new Date('2026-12-05T14:00:00Z')), '2026-12-06');
  });
});
