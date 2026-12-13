import { evaluateInversion, type AtmosphericProfile, type InversionInput } from '../../src/services/inversionService';
import type { CloudPosition, Json, WeatherSnapshotInsert } from '../../src/types/database';
import {
  INVERSION_DAYS,
  POINTS_PER_BATCH,
  PRESSURE_LEVELS,
  type DayValues,
  type LocationPoint,
  type ModelDayResult,
  type ModelId,
  type PeakRef,
  type Series,
} from './types';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isSeries(value: unknown): value is Series {
  return Array.isArray(value) && value.every((item) => item === null || typeof item === 'number');
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function clampPercent(value: number | null): number | null {
  if (value === null) return null;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function readBlock(body: unknown, name: 'daily' | 'hourly'): Record<string, unknown> {
  if (!isRecord(body)) throw new Error('Open-Meteo location response is not an object');
  const block = body[name];
  if (!isRecord(block)) throw new Error(`Open-Meteo response has no "${name}" block`);
  return block;
}

export function readTimes(block: Record<string, unknown>): string[] {
  const times = block.time;
  if (!Array.isArray(times) || !times.every((time): time is string => typeof time === 'string')) {
    throw new Error('Open-Meteo response has no valid "time" array');
  }
  return times;
}

export function readLocations(body: unknown, expected: number): Record<string, unknown>[] {
  const locations = Array.isArray(body) ? body : [body];
  if (locations.length !== expected || !locations.every(isRecord)) {
    throw new Error(`Open-Meteo returned ${locations.length} locations; expected ${expected}`);
  }
  return locations;
}

export function findSeries(block: Record<string, unknown>, variable: string, model: ModelId): Series | null {
  const value = block[variable] ?? block[`${variable}_${model}`];
  return isSeries(value) ? value : null;
}

function valueAt(series: Series | null, index: number): number | null {
  return series?.[index] ?? null;
}

export function dailyMeans(times: string[], series: Series | null, startHour = 0, endHour = 24): Map<string, number | null> {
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

export function dailyExtremes(times: string[], series: Series | null, startHour: number, endHour: number): Map<string, number | null> {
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

export function splitPeakBatches(peaks: PeakRef[], pointsPerBatch: number = POINTS_PER_BATCH): PeakRef[][] {
  const peaksPerBatch = Math.floor(pointsPerBatch / 2);
  const batches: PeakRef[][] = [];
  for (let offset = 0; offset < peaks.length; offset += peaksPerBatch) {
    batches.push(peaks.slice(offset, offset + peaksPerBatch));
  }
  return batches;
}

export function buildPoints(peaks: PeakRef[]): LocationPoint[] {
  return peaks.flatMap((peak) => [
    { peak, kind: 'peak' as const, elevation: peak.peak_elevation_m },
    {
      peak: { ...peak, latitude: peak.valley_lat ?? peak.latitude, longitude: peak.valley_lon ?? peak.longitude },
      kind: 'valley' as const,
      elevation: peak.valley_elevation_m,
    },
  ]);
}

export function emptyProfileBody(locationCount: number): unknown[] {
  return Array.from({ length: locationCount }, () => ({
    hourly: { time: [] },
  }));
}

export function mergeProfileBodies(left: unknown, right: unknown, locationCount: number): unknown[] {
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

export function parseCoreBatch(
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

export function hasWeatherValue(values: DayValues): boolean {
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

export function average(values: Array<number | null>): number | null {
  const numbers = values.filter((value): value is number => value !== null);
  if (numbers.length === 0) return null;
  return round1(numbers.reduce((sum, value) => sum + value, 0) / numbers.length);
}

export function computeAgreement(values: DayValues[]): number | null {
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

export function combinedInversion(results: ModelDayResult[]): {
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

export function retentionCutoffs(now: Date = new Date(), snapshotRetentionDays = 14, syncRunRetentionDays = 60): {
  snapshotDateBefore: string;
  syncRunStartedBefore: string;
} {
  const dayMs = 86_400_000;
  const snapshotCutoff = new Date(now.getTime() - snapshotRetentionDays * dayMs).toISOString().slice(0, 10);
  const syncRunCutoff = new Date(now.getTime() - syncRunRetentionDays * dayMs).toISOString();
  return { snapshotDateBefore: snapshotCutoff, syncRunStartedBefore: syncRunCutoff };
}

export function buildSnapshots(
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
