import type { ClosureResult } from '../types/domain';
import { evaluatePeakCondition, getDefaultForecastDate } from './decisionEngine';

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
}

function assert(condition: boolean, label: string): void {
  if (!condition) throw new Error(label);
}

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

function testExposureThresholds(): void {
  const forest = evaluatePeakCondition({ exposure_tier: 'forest' }, weather, open, 1, now);
  const alpine = evaluatePeakCondition({ exposure_tier: 'alpine' }, weather, open, 1, now);
  assertEqual(forest.status, 'green', 'forest wind threshold');
  assertEqual(alpine.status, 'orange', 'alpine wind threshold');
}

function testSeasonalClosure(): void {
  const closure: ClosureResult = { status: 'closed', closedFrom: '2026-12-01', closedUntil: '2027-05-31' };
  assertEqual(evaluatePeakCondition({ exposure_tier: 'ridge' }, weather, closure, 1, now).status, 'closed', 'closure status');
}

function testWinterGear(): void {
  const winter = { ...weather, temp_peak_min_c: -5, temp_peak_max_c: -3 };
  const result = evaluatePeakCondition({ exposure_tier: 'ridge' }, winter, open, 1, now);
  assertEqual(result.status, 'green', 'winter status');
  assert(result.recommendedGear.some((item) => item.includes('mačky')), 'winter crampons recommendation');
  assert(result.recommendedGear.some((item) => item.includes('čiapka')), 'winter warm gear recommendation');
  const forest = evaluatePeakCondition({ exposure_tier: 'forest' }, winter, open, 1, now);
  assert(forest.recommendedGear.some((item) => item.includes('nesmeky')), 'forest microspikes recommendation');
  assertEqual(
    evaluatePeakCondition({ exposure_tier: 'ridge' }, winter, open, null, now).status,
    'green',
    'calm winter remains green without a recent photo',
  );
}

function testPhotoDoesNotChangeWeatherStatus(): void {
  assertEqual(evaluatePeakCondition({ exposure_tier: 'forest' }, weather, open, null, now).status, 'green', 'missing photo does not downgrade weather');
}

function testMissingAndStaleWeather(): void {
  assertEqual(evaluatePeakCondition({ exposure_tier: 'ridge' }, null, open, 0, now).status, 'unknown', 'missing weather');
  const stale = { ...weather, fetched_at: '2026-12-04T21:59:59Z' };
  assertEqual(evaluatePeakCondition({ exposure_tier: 'ridge' }, stale, open, 0, now).status, 'unknown', 'stale weather');
  const incomplete = { ...weather, precipitation_mm: null };
  assertEqual(evaluatePeakCondition({ exposure_tier: 'ridge' }, incomplete, open, 0, now).status, 'unknown', 'incomplete weather');
}

function testDefaultForecastDate(): void {
  assertEqual(getDefaultForecastDate(new Date('2026-12-05T13:59:00Z')), '2026-12-05', 'before 15:00');
  assertEqual(getDefaultForecastDate(new Date('2026-12-05T14:00:00Z')), '2026-12-06', 'at 15:00');
}

testExposureThresholds();
testSeasonalClosure();
testWinterGear();
testPhotoDoesNotChangeWeatherStatus();
testMissingAndStaleWeather();
testDefaultForecastDate();
console.log('decisionEngine tests passed (5 cases)');
