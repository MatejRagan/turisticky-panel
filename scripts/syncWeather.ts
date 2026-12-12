/**
 * Batched Open-Meteo weather sync for peak and valley locations.
 *
 * Usage:
 *   npm run sync:weather -- --probe
 *   npm run sync:weather -- --dry-run
 *   npm run sync:weather
 */
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { evaluateInversion, type AtmosphericProfile, type InversionInput, type PressureLevel } from '../src/services/inversionService';
import type { CloudPosition, Database, Json, WeatherSnapshotInsert } from '../src/types/database';

const API_URL = 'https://api.open-meteo.com/v1/forecast';
const MODELS = ['icon_seamless', 'ecmwf_ifs025', 'gfs_seamless'] as const;
type ModelId = (typeof MODELS)[number];
const TIMEZONE = 'Europe/Bratislava';
const FORECAST_DAYS = 7;
const INVERSION_DAYS = 4;
const POINTS_PER_BATCH = 24;
const MAX_CONCURRENT_REQUESTS = 1;
const MAX_ATTEMPTS = 5;
const REQUEST_TIMEOUT_MS = 20_000;
const REQUEST_DELAY_MS = 2_000;
const RATE_LIMIT_RETRY_DELAY_MS = 15_000;
const BATCH_DELAY_MS = 2_000;
const SEED_FILE = fileURLToPath(new URL('../src/data/peaks-seed.json', import.meta.url));

const DAILY_VARIABLES = [
  'temperature_2m_max',
  'temperature_2m_min',
  'wind_speed_10m_max',
  'wind_gusts_10m_max',
  'precipitation_sum',
  'snowfall_sum',
] as const;
const CORE_HOURLY_VARIABLES = ['cloud_cover', 'temperature_2m', 'wind_speed_10m', 'wind_gusts_10m'] as const;
const PROFILE_HOURLY_VARIABLES = [
  'temperature_925hPa',
  'temperature_850hPa',
  'temperature_700hPa',
  'relative_humidity_925hPa',
  'relative_humidity_850hPa',
  'relative_humidity_700hPa',
  'cloud_cover_low',
  'cloud_cover_mid',
  'cloud_cover_high',
] as const;
const PRESSURE_LEVELS: readonly PressureLevel[] = ['925', '850', '700'];

type Series = (number | null)[];

interface PeakRef {
  id: string;
  slug: string;
  latitude: number;
  longitude: number;
  peak_elevation_m: number;
  valley_elevation_m: number;
  valley_lat: number | null;
  valley_lon: number | null;
}

interface LocationPoint {
  peak: PeakRef;
  kind: 'peak' | 'valley';
  elevation: number;
}

interface DayValues {
  temp_peak_day: number | null;
  temp_valley_day: number | null;
  wind_peak_day: number | null;
  gust_peak_day: number | null;
  wind_valley_day: number | null;
  gust_valley_day: number | null;
  temp_peak_max: number | null;
  temp_peak_min: number | null;
  temp_valley_max: number | null;
  temp_valley_min: number | null;
  wind_max: number | null;
  gust_max: number | null;
  precip: number | null;
  snow: number | null;
  cloud: number | null;
  atmosphere: InversionInput | null;
}

interface ModelDayResult {
  model: ModelId;
  values: DayValues;
  inversion: ReturnType<typeof evaluateInversion> | null;
}

interface BatchModelResult {
  batchIndex: number;
  model: ModelId;
  valuesByPeak: Map<string, Map<string, DayValues>>;
  errors: string[];
}

class OpenMeteoError extends Error {
  readonly status: number | null;

  constructor(
    message: string,
    status: number | null,
  ) {
    super(message);
    this.name = 'OpenMeteoError';
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSeries(value: unknown): value is Series {
  return Array.isArray(value) && value.every((item) => item === null || typeof item === 'number');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clampPercent(value: number | null): number | null {
  if (value === null) return null;
  return Math.min(100, Math.max(0, Math.round(value)));
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name} (check your .env file)`);
  return value;
}

function readBlock(body: unknown, name: 'daily' | 'hourly'): Record<string, unknown> {
  if (!isRecord(body)) throw new Error('Open-Meteo location response is not an object');
  const block = body[name];
  if (!isRecord(block)) throw new Error(`Open-Meteo response has no "${name}" block`);
  return block;
}

function readTimes(block: Record<string, unknown>): string[] {
  const times = block.time;
  if (!Array.isArray(times) || !times.every((time): time is string => typeof time === 'string')) {
    throw new Error('Open-Meteo response has no valid "time" array');
  }
  return times;
}

function readLocations(body: unknown, expected: number): Record<string, unknown>[] {
  const locations = Array.isArray(body) ? body : [body];
  if (locations.length !== expected || !locations.every(isRecord)) {
    throw new Error(`Open-Meteo returned ${locations.length} locations; expected ${expected}`);
  }
  return locations;
}

function findSeries(block: Record<string, unknown>, variable: string, model: ModelId): Series | null {
  const value = block[variable] ?? block[`${variable}_${model}`];
  return isSeries(value) ? value : null;
}

function valueAt(series: Series | null, index: number): number | null {
  return series?.[index] ?? null;
}

function dailyMeans(times: string[], series: Series | null, startHour = 0, endHour = 24): Map<string, number | null> {
  const totals = new Map<string, { sum: number; count: number }>();
  times.forEach((time, index) => {
    const hour = Number(time.slice(11, 13));
    if (hour < startHour || hour > endHour || (endHour === 24 && hour === 24)) return;
    const value = series?.[index];
    if (value === null || value === undefined) return;
    const date = time.slice(0, 10);
    const entry = totals.get(date) ?? { sum: 0, count: 0 };
    entry.sum += value;
    entry.count += 1;
    totals.set(date, entry);
  });
  return new Map([...totals].map(([date, entry]) => [date, entry.sum / entry.count]));
}

function dailyExtremes(times: string[], series: Series | null, startHour: number, endHour: number): Map<string, number | null> {
  const values = new Map<string, number[]>();
  times.forEach((time, index) => {
    const hour = Number(time.slice(11, 13));
    const value = series?.[index];
    if (hour < startHour || hour > endHour || value == null) return;
    const date = time.slice(0, 10);
    values.set(date, [...(values.get(date) ?? []), value]);
  });
  return new Map([...values].map(([date, items]) => [date, Math.max(...items)]));
}

function buildParams(points: LocationPoint[], model: ModelId, hourly: readonly string[]): URLSearchParams {
  return new URLSearchParams({
    latitude: points.map((point) => String(point.peak.latitude)).join(','),
    longitude: points.map((point) => String(point.peak.longitude)).join(','),
    elevation: points.map((point) => String(point.elevation)).join(','),
    models: model,
    timezone: TIMEZONE,
    forecast_days: String(FORECAST_DAYS),
    ...(hourly.length > 0 ? { hourly: hourly.join(',') } : {}),
  });
}

async function fetchForecast(params: URLSearchParams): Promise<unknown> {
  let lastError: OpenMeteoError = new OpenMeteoError('Open-Meteo request failed', null);
  const url = `${API_URL}?${params.toString()}`;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    let retryDelayMs = REQUEST_DELAY_MS;
    let rateLimited = false;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      if (!response.ok) {
        lastError = new OpenMeteoError(`Open-Meteo HTTP ${response.status}`, response.status);
        if (response.status !== 429 && response.status < 500) break;
        if (response.status === 429) {
          rateLimited = true;
          const retryAfter = response.headers.get('retry-after');
          const retryAfterSeconds = retryAfter === null ? Number.NaN : Number(retryAfter);
          const retryAfterDate = retryAfter === null ? Number.NaN : Date.parse(retryAfter);
          const serverDelayMs = Number.isFinite(retryAfterSeconds)
            ? retryAfterSeconds * 1_000
            : Number.isFinite(retryAfterDate)
              ? Math.max(0, retryAfterDate - Date.now())
              : 0;
          const fallbackDelayMs = RATE_LIMIT_RETRY_DELAY_MS * 2 ** (attempt - 1);
          retryDelayMs = Math.max(REQUEST_DELAY_MS, serverDelayMs, fallbackDelayMs);
          lastError = new OpenMeteoError(
            `Open-Meteo HTTP 429 (retry ${Math.ceil(retryDelayMs / 1_000)}s)`,
            response.status,
          );
        }
      } else {
        return await response.json();
      }
    } catch (error) {
      lastError = new OpenMeteoError(
        error instanceof Error ? `Open-Meteo request error: ${error.message}` : 'Open-Meteo request error',
        null,
      );
    } finally {
      if (attempt < MAX_ATTEMPTS) await sleep(retryDelayMs);
    }

    if (attempt < MAX_ATTEMPTS && !rateLimited) await sleep(1_000 * 2 ** (attempt - 1));
  }

  throw lastError;
}

async function mapConcurrent<T, R>(items: T[], concurrency: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const worker = async (): Promise<void> => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await work(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

function splitPeakBatches(peaks: PeakRef[]): PeakRef[][] {
  const peaksPerBatch = Math.floor(POINTS_PER_BATCH / 2);
  const batches: PeakRef[][] = [];
  for (let offset = 0; offset < peaks.length; offset += peaksPerBatch) {
    batches.push(peaks.slice(offset, offset + peaksPerBatch));
  }
  return batches;
}

function buildPoints(peaks: PeakRef[]): LocationPoint[] {
  return peaks.flatMap((peak) => [
    { peak, kind: 'peak' as const, elevation: peak.peak_elevation_m },
    { peak: { ...peak, latitude: peak.valley_lat ?? peak.latitude, longitude: peak.valley_lon ?? peak.longitude }, kind: 'valley' as const, elevation: peak.valley_elevation_m },
  ]);
}

function mergeProfileBodies(left: unknown, right: unknown, locationCount: number): unknown[] {
  const leftLocations = readLocations(left, locationCount);
  const rightLocations = readLocations(right, locationCount);
  return leftLocations.map((location, index) => {
    const leftHourly = readBlock(location, 'hourly');
    const rightHourly = readBlock(rightLocations[index], 'hourly');
    return {
      hourly: { ...leftHourly, ...rightHourly, time: leftHourly.time ?? rightHourly.time },
    };
  });
}

async function fetchProfileBatch(
  points: LocationPoint[],
  model: ModelId,
  variables: readonly string[],
): Promise<{ body: unknown; missing: string[] }> {
  try {
    const body = await fetchForecast(buildParams(points, model, variables));
    const locations = readLocations(body, points.length);
    const missing = variables.filter((variable) => {
      return !locations.some((location) => {
        const hourly = readBlock(location, 'hourly');
        const series = hourly[variable] ?? hourly[`${variable}_${model}`];
        return isSeries(series) && series.some((value) => typeof value === 'number');
      });
    });
    if (missing.length === variables.length && variables.length > 1) {
      const midpoint = Math.ceil(variables.length / 2);
      const left = await fetchProfileBatch(points, model, variables.slice(0, midpoint));
      const right = await fetchProfileBatch(points, model, variables.slice(midpoint));
      return {
        body: mergeProfileBodies(left.body, right.body, points.length),
        missing: [...left.missing, ...right.missing],
      };
    }
    if (missing.length > 0) {
      const recovered = await fetchProfileBatch(points, model, missing);
      return {
        body: mergeProfileBodies(body, recovered.body, points.length),
        missing: recovered.missing,
      };
    }
    return { body, missing };
  } catch (error) {
    if (!(error instanceof OpenMeteoError) || error.status !== 400) throw error;
    if (variables.length === 1) return { body: emptyProfileBody(points.length), missing: [...variables] };
    const midpoint = Math.ceil(variables.length / 2);
    const left = await fetchProfileBatch(points, model, variables.slice(0, midpoint));
    const right = await fetchProfileBatch(points, model, variables.slice(midpoint));
    return {
      body: mergeProfileBodies(left.body, right.body, points.length),
      missing: [...left.missing, ...right.missing],
    };
  }
}

function profileForDate(
  block: Record<string, unknown>,
  times: string[],
  model: ModelId,
  date: string,
): { profile: AtmosphericProfile; cloudCoverPct: InversionInput['cloudCoverPct'] } {
  const profile: AtmosphericProfile = {
    temperatureC: { '925': null, '850': null, '700': null },
    relativeHumidityPct: { '925': null, '850': null, '700': null },
  };
  for (const level of PRESSURE_LEVELS) {
    const temperature = dailyMeans(times, findSeries(block, `temperature_${level}hPa`, model), 8, 14).get(date);
    const humidity = dailyMeans(times, findSeries(block, `relative_humidity_${level}hPa`, model), 8, 14).get(date);
    profile.temperatureC[level] = temperature == null ? null : round1(temperature);
    profile.relativeHumidityPct[level] = humidity == null ? null : clampPercent(humidity);
  }
  const cloudValue = (layer: 'low' | 'mid' | 'high'): number | null => {
    const value = dailyMeans(times, findSeries(block, `cloud_cover_${layer}`, model), 8, 14).get(date);
    return value == null ? null : clampPercent(value);
  };
  return {
    profile,
    cloudCoverPct: { low: cloudValue('low'), mid: cloudValue('mid'), high: cloudValue('high') },
  };
}

function seriesMeanForDate(
  block: Record<string, unknown>,
  times: string[],
  variable: string,
  model: ModelId,
  date: string,
): number | null {
  const value = dailyMeans(times, findSeries(block, variable, model)).get(date);
  return value == null ? null : round1(value);
}

function parseCoreBatch(
  peaks: PeakRef[],
  model: ModelId,
  body: unknown,
  profileBody: unknown,
): Map<string, Map<string, DayValues>> {
  const points = buildPoints(peaks);
  const coreLocations = readLocations(body, points.length);
  const profileLocations = readLocations(profileBody, points.length);
  const result = new Map<string, Map<string, DayValues>>();

  peaks.forEach((peak, peakIndex) => {
    const peakLocationIndex = peakIndex * 2;
    const valleyLocationIndex = peakLocationIndex + 1;
    const peakDaily = readBlock(coreLocations[peakLocationIndex], 'daily');
    const valleyDaily = readBlock(coreLocations[valleyLocationIndex], 'daily');
    const peakHourly = readBlock(coreLocations[peakLocationIndex], 'hourly');
    const valleyHourly = readBlock(coreLocations[valleyLocationIndex], 'hourly');
    const peakProfile = readBlock(profileLocations[peakLocationIndex], 'hourly');
    const valleyProfile = readBlock(profileLocations[valleyLocationIndex], 'hourly');
    const days = readTimes(peakDaily);
    const valleyDayIndices = new Map(readTimes(valleyDaily).map((date, index) => [date, index]));
    const peakHourlyTimes = readTimes(peakHourly);
    const valleyHourlyTimes = readTimes(valleyHourly);
    const peakProfileTimes = readTimes(peakProfile);
    const valleyProfileTimes = readTimes(valleyProfile);
    const peakDays = new Map<string, DayValues>();

    days.forEach((date, index) => {
      const valleyIndex = valleyDayIndices.get(date);
      if (valleyIndex === undefined) return;
      const dailyValue = (block: Record<string, unknown>, variable: string, dayIndex: number): number | null =>
        valueAt(findSeries(block, variable, model), dayIndex);
      const peakAtmosphere = profileForDate(peakProfile, peakProfileTimes, model, date);
      const valleyAtmosphere = profileForDate(valleyProfile, valleyProfileTimes, model, date);
      const atmosphere = index < INVERSION_DAYS
        ? {
            peakElevationM: peak.peak_elevation_m,
            valleyElevationM: peak.valley_elevation_m,
            peak: peakAtmosphere.profile,
            valley: valleyAtmosphere.profile,
            cloudCoverPct: peakAtmosphere.cloudCoverPct,
          }
        : null;

      peakDays.set(date, {
        temp_peak_day: dailyMeans(peakHourlyTimes, findSeries(peakHourly, 'temperature_2m', model), 8, 16).get(date) ?? null,
        temp_valley_day: dailyMeans(valleyHourlyTimes, findSeries(valleyHourly, 'temperature_2m', model), 8, 16).get(date) ?? null,
        wind_peak_day: dailyExtremes(peakHourlyTimes, findSeries(peakHourly, 'wind_speed_10m', model), 8, 16).get(date) ?? null,
        gust_peak_day: dailyExtremes(peakHourlyTimes, findSeries(peakHourly, 'wind_gusts_10m', model), 8, 16).get(date) ?? null,
        wind_valley_day: dailyExtremes(valleyHourlyTimes, findSeries(valleyHourly, 'wind_speed_10m', model), 8, 16).get(date) ?? null,
        gust_valley_day: dailyExtremes(valleyHourlyTimes, findSeries(valleyHourly, 'wind_gusts_10m', model), 8, 16).get(date) ?? null,
        temp_peak_max: dailyValue(peakDaily, 'temperature_2m_max', index),
        temp_peak_min: dailyValue(peakDaily, 'temperature_2m_min', index),
        temp_valley_max: dailyValue(valleyDaily, 'temperature_2m_max', valleyIndex),
        temp_valley_min: dailyValue(valleyDaily, 'temperature_2m_min', valleyIndex),
        wind_max: dailyValue(peakDaily, 'wind_speed_10m_max', index),
        gust_max: dailyValue(peakDaily, 'wind_gusts_10m_max', index),
        precip: dailyValue(peakDaily, 'precipitation_sum', index),
        snow: dailyValue(peakDaily, 'snowfall_sum', index),
        cloud: seriesMeanForDate(peakHourly, peakHourlyTimes, 'cloud_cover', model, date),
        atmosphere,
      });
    });
    result.set(peak.slug, peakDays);
  });
  return result;
}

async function fetchModelBatch(batch: PeakRef[], batchIndex: number, model: ModelId): Promise<BatchModelResult> {
  const points = buildPoints(batch);
  const errors: string[] = [];
  try {
    const coreParams = buildParams(points, model, CORE_HOURLY_VARIABLES);
    coreParams.set('daily', DAILY_VARIABLES.join(','));
    const coreBody = await fetchForecast(coreParams);

    let profileBody: unknown = null;
    try {
      const profile = await fetchProfileBatch(points, model, PROFILE_HOURLY_VARIABLES);
      profileBody = profile.body;
      errors.push(...profile.missing.map((variable) => `${model} batch ${batchIndex + 1} missing profile variable ${variable}`));
    } catch (error) {
      errors.push(`${model} batch ${batchIndex + 1} profile: ${formatError(error)}`);
    }

    const valuesByPeak = profileBody === null
      ? parseCoreBatch(batch, model, coreBody, emptyProfileBody(points.length))
      : parseCoreBatch(batch, model, coreBody, profileBody);
    return { batchIndex, model, valuesByPeak, errors };
  } catch (error) {
    return {
      batchIndex,
      model,
      valuesByPeak: new Map(),
      errors: [`${model} batch ${batchIndex + 1}: ${formatError(error)}`],
    };
  }
}

function emptyProfileBody(locationCount: number): unknown[] {
  return Array.from({ length: locationCount }, () => ({
    hourly: { time: [] },
  }));
}

function formatError(error: unknown): string {
  if (error instanceof OpenMeteoError) return error.message;
  return error instanceof Error ? error.message : String(error);
}

function hasWeatherValue(values: DayValues): boolean {
  return [
    values.temp_peak_max,
    values.temp_peak_day,
    values.temp_valley_day,
    values.wind_peak_day,
    values.gust_peak_day,
    values.wind_valley_day,
    values.gust_valley_day,
    values.temp_peak_min,
    values.temp_valley_max,
    values.temp_valley_min,
    values.wind_max,
    values.gust_max,
    values.precip,
    values.snow,
    values.cloud,
  ].some((value) => value !== null);
}

function average(values: Array<number | null>): number | null {
  const numbers = values.filter((value): value is number => value !== null);
  if (numbers.length === 0) return null;
  return round1(numbers.reduce((sum, value) => sum + value, 0) / numbers.length);
}

function computeAgreement(values: DayValues[]): number | null {
  const metrics: Array<{ key: keyof DayValues; tolerance: number; weight: number }> = [
    { key: 'precip', tolerance: 10, weight: 0.25 },
    { key: 'wind_max', tolerance: 30, weight: 0.2 },
    { key: 'temp_peak_max', tolerance: 6, weight: 0.2 },
    { key: 'snow', tolerance: 10, weight: 0.15 },
    { key: 'gust_max', tolerance: 40, weight: 0.1 },
    { key: 'cloud', tolerance: 60, weight: 0.1 },
  ];
  let scoreTotal = 0;
  let weightTotal = 0;
  for (const { key, tolerance, weight } of metrics) {
    const numbers = values
      .map((value) => value[key])
      .filter((value): value is number => typeof value === 'number');
    if (numbers.length < 2) continue;
    const spread = Math.max(...numbers) - Math.min(...numbers);
    scoreTotal += (1 - Math.min(spread / tolerance, 1)) * weight;
    weightTotal += weight;
  }
  return weightTotal === 0 ? null : Math.round((100 * scoreTotal) / weightTotal);
}

function combinedInversion(results: ModelDayResult[]): {
  tempInversion: boolean | null;
  cloudPosition: CloudPosition | null;
  confidence: number | null;
} {
  const icon = results.find((result) => result.model === 'icon_seamless')?.inversion ?? null;
  const ecmwf = results.find((result) => result.model === 'ecmwf_ifs025')?.inversion ?? null;
  const gfs = results.find((result) => result.model === 'gfs_seamless')?.inversion ?? null;
  let tempInversion: boolean | null = null;
  let confidence: number | null = null;

  if (icon?.tempInversion !== null && icon !== null) {
    if (ecmwf?.tempInversion !== null && ecmwf !== null) {
      if (icon.tempInversion === ecmwf.tempInversion) {
        tempInversion = icon.tempInversion;
        confidence = Math.round(((icon.confidence ?? 0) + (ecmwf.confidence ?? 0)) / 2);
      }
    } else {
      tempInversion = icon.tempInversion;
      confidence = Math.round((icon.confidence ?? 0) * 0.75);
    }
  } else if (ecmwf?.tempInversion !== null && ecmwf !== null) {
    if (gfs?.tempInversion !== null && gfs !== null) {
      if (ecmwf.tempInversion === gfs.tempInversion) {
        tempInversion = ecmwf.tempInversion;
        confidence = Math.round(((ecmwf.confidence ?? 0) + (gfs.confidence ?? 0)) / 2);
      }
    } else {
      tempInversion = ecmwf.tempInversion;
      confidence = Math.round((ecmwf.confidence ?? 0) * 0.65);
    }
  } else if (gfs?.tempInversion !== null && gfs !== null) {
    tempInversion = gfs.tempInversion;
    confidence = Math.round((gfs.confidence ?? 0) * 0.5);
  }

  const iconCloud = icon?.cloudPosition;
  const ecmwfCloud = ecmwf?.cloudPosition;
  const cloudPosition =
    iconCloud && ecmwfCloud
      ? iconCloud === ecmwfCloud
        ? iconCloud
        : 'uncertain'
      : iconCloud ?? ecmwfCloud ?? gfs?.cloudPosition ?? null;
  if (cloudPosition === 'uncertain') confidence = confidence === null ? null : Math.min(confidence, 40);
  return {
    tempInversion,
    cloudPosition,
    confidence,
  };
}

function modelJson(values: DayValues, inversion: ReturnType<typeof evaluateInversion> | null): Json {
  return {
    temp_peak_max: values.temp_peak_max,
    temp_peak_day: values.temp_peak_day,
    temp_valley_day: values.temp_valley_day,
    wind_peak_day: values.wind_peak_day,
    gust_peak_day: values.gust_peak_day,
    wind_valley_day: values.wind_valley_day,
    gust_valley_day: values.gust_valley_day,
    temp_peak_min: values.temp_peak_min,
    temp_valley_max: values.temp_valley_max,
    temp_valley_min: values.temp_valley_min,
    wind_max: values.wind_max,
    gust_max: values.gust_max,
    precip: values.precip,
    snow: values.snow,
    cloud: values.cloud,
    inversion: inversion
      ? {
          temp_inversion: inversion.tempInversion,
          cloud_position: inversion.cloudPosition,
          confidence: inversion.confidence,
        }
      : null,
  };
}

function buildSnapshots(
  peak: PeakRef,
  modelValues: Map<ModelId, Map<string, DayValues>>,
  fetchedAt: string,
): WeatherSnapshotInsert[] {
  const dates = new Set([...modelValues.values()].flatMap((days) => [...days.keys()]));
  const snapshots: WeatherSnapshotInsert[] = [];

  for (const date of dates) {
    const dayModels = [...modelValues.entries()]
      .map(([model, days]) => {
        const values = days.get(date);
        if (!values || !hasWeatherValue(values)) return null;
        const inversion = values.atmosphere ? evaluateInversion(values.atmosphere) : null;
        return { model, values, inversion };
      })
      .filter((entry): entry is ModelDayResult => entry !== null);
    if (dayModels.length === 0) continue;

    const values = dayModels.map((entry) => entry.values);
    const inversion = combinedInversion(dayModels);
    const rawModels: { [key: string]: Json | undefined } = {};
    for (const entry of dayModels) rawModels[entry.model] = modelJson(entry.values, entry.inversion);

    snapshots.push({
      peak_id: peak.id,
      forecast_date: date,
      fetched_at: fetchedAt,
      temp_peak_min_c: average(values.map((value) => value.temp_peak_min)),
      temp_peak_max_c: average(values.map((value) => value.temp_peak_max)),
      temp_valley_min_c: average(values.map((value) => value.temp_valley_min)),
      temp_valley_max_c: average(values.map((value) => value.temp_valley_max)),
      temp_peak_day_c: average(values.map((value) => value.temp_peak_day)),
      temp_valley_day_c: average(values.map((value) => value.temp_valley_day)),
      wind_peak_day_kmh: average(values.map((value) => value.wind_peak_day)),
      gust_peak_day_kmh: average(values.map((value) => value.gust_peak_day)),
      wind_valley_day_kmh: average(values.map((value) => value.wind_valley_day)),
      gust_valley_day_kmh: average(values.map((value) => value.gust_valley_day)),
      wind_speed_max_kmh: average(values.map((value) => value.wind_max)),
      wind_gust_max_kmh: average(values.map((value) => value.gust_max)),
      precipitation_mm: average(values.map((value) => value.precip)),
      snowfall_cm: average(values.map((value) => value.snow)),
      cloud_cover_pct: clampPercent(average(values.map((value) => value.cloud))),
      model_agreement_index: computeAgreement(values),
      source_models: dayModels.map((entry) => entry.model),
      raw_payload: {
        elevations_m: { peak: peak.peak_elevation_m, valley: peak.valley_elevation_m },
        models: rawModels,
      },
      temp_inversion: inversion.tempInversion,
      cloud_position: inversion.cloudPosition,
      inversion_confidence: inversion.confidence,
    });
  }

  return snapshots;
}

async function runProbe(): Promise<void> {
  const sample: PeakRef = {
    id: 'probe',
    slug: 'probe',
    latitude: 49.1795,
    longitude: 20.0881,
    peak_elevation_m: 2503,
    valley_elevation_m: 1494,
    valley_lat: null,
    valley_lon: null,
  };
  const points = buildPoints([sample]);
  console.log(`Checking ${points.length} locations per request: multi-coordinate and elevation support.`);
  for (const model of MODELS) {
    const coreParams = buildParams(points, model, CORE_HOURLY_VARIABLES);
    coreParams.set('daily', DAILY_VARIABLES.join(','));
    try {
      const coreLocations = readLocations(await fetchForecast(coreParams), points.length);
      console.log(`${model} core daily keys: ${Object.keys(readBlock(coreLocations[0], 'daily')).join(', ')}`);
    } catch (error) {
      console.error(`${model} core probe failed: ${formatError(error)}`);
    }
    try {
      const profileLocations = readLocations(
        await fetchForecast(buildParams(points, model, PROFILE_HOURLY_VARIABLES)),
        points.length,
      );
      const returned = PROFILE_HOURLY_VARIABLES.filter((variable) => {
        return profileLocations.some((location) => {
          const hourly = readBlock(location, 'hourly');
          const series = hourly[variable] ?? hourly[`${variable}_${model}`];
          return isSeries(series) && series.some((value) => typeof value === 'number');
        });
      });
      const missing = PROFILE_HOURLY_VARIABLES.filter((variable) => !returned.includes(variable));
      console.log(`${model} profile variables returned: ${returned.join(', ') || 'none'}`);
      if (missing.length > 0) {
        console.log(`${model} profile response omitted: ${missing.join(', ')}; checking those variables separately.`);
        const supported = await probeVariables(points, model, missing);
        console.log(`${model} separately available: ${supported.join(', ') || 'none'}`);
      }
    } catch (error) {
      if (error instanceof OpenMeteoError && error.status === 400) {
        const supported = await probeVariables(points, model, [...PROFILE_HOURLY_VARIABLES]);
        console.log(`${model} separately available: ${supported.join(', ') || 'none'}`);
      } else {
        console.error(`${model} profile probe failed: ${formatError(error)}`);
      }
    }
  }
}

async function probeVariables(
  points: LocationPoint[],
  model: ModelId,
  variables: readonly string[],
): Promise<string[]> {
  if (variables.length === 0) return [];
  try {
    const locations = readLocations(await fetchForecast(buildParams(points, model, variables)), points.length);
    return variables.filter((variable) => {
      return locations.some((location) => {
        const hourly = readBlock(location, 'hourly');
        const series = hourly[variable] ?? hourly[`${variable}_${model}`];
        return isSeries(series) && series.some((value) => typeof value === 'number');
      });
    });
  } catch (error) {
    if (!(error instanceof OpenMeteoError) || error.status !== 400) throw error;
    if (variables.length === 1) return [];
    const midpoint = Math.ceil(variables.length / 2);
    const left = await probeVariables(points, model, variables.slice(0, midpoint));
    const right = await probeVariables(points, model, variables.slice(midpoint));
    return [...left, ...right];
  }
}

function isPeakRef(value: unknown): value is PeakRef {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.slug === 'string' &&
    typeof value.latitude === 'number' &&
    typeof value.longitude === 'number' &&
    typeof value.peak_elevation_m === 'number' &&
    typeof value.valley_elevation_m === 'number' &&
    (value.valley_lat === null || typeof value.valley_lat === 'number') &&
    (value.valley_lon === null || typeof value.valley_lon === 'number') &&
    ((value.valley_lat === null) === (value.valley_lon === null))
  );
}

async function loadSeedPeaks(): Promise<PeakRef[]> {
  const parsed: unknown = JSON.parse(await readFile(SEED_FILE, 'utf8'));
  if (!Array.isArray(parsed) || !parsed.every(isRecord)) throw new Error('peaks-seed.json must be an array of peak records');
  const peaks = parsed.map((peak) => ({
    id: typeof peak.slug === 'string' ? peak.slug : '',
    slug: peak.slug,
    latitude: peak.latitude,
    longitude: peak.longitude,
    peak_elevation_m: peak.peak_elevation_m,
    valley_elevation_m: peak.valley_elevation_m,
    valley_lat: typeof peak.valley_lat === 'number' ? peak.valley_lat : null,
    valley_lon: typeof peak.valley_lon === 'number' ? peak.valley_lon : null,
  }));
  if (!peaks.every(isPeakRef)) throw new Error('peaks-seed.json contains invalid peak coordinates or elevations');
  return peaks;
}

async function loadDatabase(): Promise<{
  peaks: PeakRef[];
  supabase: ReturnType<typeof createClient<Database>>;
}> {
  const supabase = createClient<Database>(requireEnv('VITE_SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase
    .from('peaks')
    .select('id, slug, latitude, longitude, peak_elevation_m, valley_elevation_m, valley_lat, valley_lon')
    .order('slug', { ascending: true });
  if (error) throw new Error(`Loading peaks failed: ${error.message}`);
  if (data.length === 0) throw new Error('Table public.peaks is empty - run "npm run seed:peaks" first.');
  return { peaks: data, supabase };
}

async function finishRun(
  supabase: ReturnType<typeof createClient<Database>>,
  runId: string,
  update: Database['public']['Tables']['sync_runs']['Update'],
): Promise<void> {
  const { error } = await supabase.from('sync_runs').update(update).eq('id', runId);
  if (error) throw new Error(`Updating sync_runs failed: ${error.message}`);
}

async function runSync(dryRun: boolean): Promise<void> {
  const database = dryRun ? null : await loadDatabase();
  const peaks = database?.peaks ?? (await loadSeedPeaks());
  const supabase = database?.supabase ?? null;
  const fetchedAt = new Date().toISOString();
  const batches = splitPeakBatches(peaks);
  console.log(
    `${dryRun ? '[dry-run] ' : ''}Syncing ${peaks.length} peaks in ${batches.length} batches ` +
      `(${POINTS_PER_BATCH} locations maximum, ${MODELS.join(', ')}).`,
  );

  let runId: string | null = null;
  if (supabase) {
    const { data, error } = await supabase
      .from('sync_runs')
      .insert({ status: 'running', peaks_total: peaks.length, peaks_succeeded: 0 })
      .select('id')
      .single();
    if (error) throw new Error(`Creating sync_runs record failed: ${error.message}`);
    runId = data.id;
  }

  const errors: string[] = [];
  const succeeded = new Set<string>();
  try {
    for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
      const batch = batches[batchIndex];
      const batchResults = await mapConcurrent([...MODELS], MAX_CONCURRENT_REQUESTS, (model) =>
        fetchModelBatch(batch, batchIndex, model),
      );
      const byPeak = new Map<string, Map<ModelId, Map<string, DayValues>>>();
      for (const result of batchResults) {
        errors.push(...result.errors);
        for (const [slug, days] of result.valuesByPeak) {
          const models = byPeak.get(slug) ?? new Map<ModelId, Map<string, DayValues>>();
          models.set(result.model, days);
          byPeak.set(slug, models);
        }
      }

      const snapshots = batch.flatMap((peak) => {
        const peakSnapshots = buildSnapshots(peak, byPeak.get(peak.slug) ?? new Map(), fetchedAt);
        if (peakSnapshots.length > 0) succeeded.add(peak.slug);
        return peakSnapshots;
      });

      if (snapshots.length > 0 && supabase) {
        const { error } = await supabase
          .from('weather_snapshots')
          .upsert(snapshots, { onConflict: 'peak_id,forecast_date' });
        if (error) {
          errors.push(`batch ${batchIndex + 1} database upsert: ${error.message}`);
          for (const peak of batch) succeeded.delete(peak.slug);
        }
      }
      console.log(
        `${dryRun ? 'Computed' : 'Processed'} batch ${batchIndex + 1}/${batches.length}: ` +
          `${snapshots.length} snapshot rows from ${batchResults.filter((result) => result.valuesByPeak.size > 0).length}/${MODELS.length} models.`,
      );
      if (batchIndex < batches.length - 1) await sleep(BATCH_DELAY_MS);
    }

    const failures = peaks.length - succeeded.size;
    if (failures > 0) {
      for (const peak of peaks) {
        if (!succeeded.has(peak.slug)) errors.push(`${peak.slug}: no weather snapshots produced`);
      }
    }
    const status = failures === peaks.length ? 'failed' : failures > 0 || errors.length > 0 ? 'partial' : 'success';
    const errorSummary = errors.length > 0 ? errors.slice(0, 12).join('; ').slice(0, 2000) : null;
    if (runId && supabase) {
      await finishRun(supabase, runId, {
        status,
        peaks_succeeded: succeeded.size,
        finished_at: new Date().toISOString(),
        error_summary: errorSummary,
      });
    }

    console.log(
      `\n${dryRun ? 'Computed' : 'Upserted'} snapshots for ${succeeded.size}/${peaks.length} peaks. ` +
        `Sync status: ${status}.`,
    );
    if (errors.length > 0) console.error(`Issues: ${errorSummary}`);
    if (status === 'failed' || (status === 'partial' && !dryRun)) process.exitCode = 1;
  } catch (error) {
    const message = formatError(error);
    if (runId && supabase) {
      await finishRun(supabase, runId, {
        status: 'failed',
        peaks_succeeded: succeeded.size,
        finished_at: new Date().toISOString(),
        error_summary: message.slice(0, 2000),
      });
    }
    throw error;
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--probe')) {
    await runProbe();
    return;
  }
  await runSync(args.includes('--dry-run'));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
