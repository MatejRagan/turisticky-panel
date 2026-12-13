import { supabase } from './supabaseClient';
import type { WeatherSnapshotRow } from '../types/database';
import { TtlCache } from './ttlCache';

const WEATHER_CACHE_TTL_MS = 5 * 60 * 1_000;
const mapSummaryCache = new TtlCache<string, MapWeatherSummary[]>(WEATHER_CACHE_TTL_MS);
const weatherRangeCache = new TtlCache<string, WeatherSnapshotRow[]>(WEATHER_CACHE_TTL_MS);

export function clearWeatherCache(): void {
  mapSummaryCache.clear();
  weatherRangeCache.clear();
}

/** Small projection used by the map; intentionally excludes raw_payload. */
export type MapWeatherSummary = Pick<
  WeatherSnapshotRow,
  | 'peak_id'
  | 'forecast_date'
  | 'fetched_at'
  | 'temp_peak_min_c'
  | 'temp_peak_max_c'
  | 'temp_peak_day_c'
  | 'temp_valley_day_c'
  | 'wind_peak_day_kmh'
  | 'gust_peak_day_kmh'
  | 'wind_valley_day_kmh'
  | 'gust_valley_day_kmh'
  | 'wind_speed_max_kmh'
  | 'wind_gust_max_kmh'
  | 'precipitation_mm'
  | 'snowfall_cm'
  | 'cloud_position'
>;

/**
 * Read-only access to weather snapshots (written by the sync worker
 * via service_role, see scripts/syncWeather.ts in a later step).
 * Dates are ISO calendar dates in the format "YYYY-MM-DD".
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function assertIsoDate(value: string, label: string): void {
  if (!ISO_DATE.test(value)) {
    throw new Error(`weatherService: ${label} must be "YYYY-MM-DD", got "${value}"`);
  }
}

/** The snapshot for one peak and one forecast date, or null if none exists yet. */
export async function getWeatherForDate(
  peakId: string,
  forecastDate: string,
): Promise<WeatherSnapshotRow | null> {
  assertIsoDate(forecastDate, 'forecastDate');

  const { data, error } = await supabase
    .from('weather_snapshots')
    .select('*')
    .eq('peak_id', peakId)
    .eq('forecast_date', forecastDate)
    .maybeSingle();

  if (error) {
    throw new Error(`weatherService.getWeatherForDate failed: ${error.message}`);
  }
  return data;
}

/** Snapshots for one peak in an inclusive date range, sorted from oldest to newest. */
export async function getWeatherRange(
  peakId: string,
  fromDate: string,
  toDate: string,
): Promise<WeatherSnapshotRow[]> {
  assertIsoDate(fromDate, 'fromDate');
  assertIsoDate(toDate, 'toDate');

  return weatherRangeCache.getOrLoad(`${peakId}:${fromDate}:${toDate}`, async () => {
    const { data, error } = await supabase
      .from('weather_snapshots')
      .select('*')
      .eq('peak_id', peakId)
      .gte('forecast_date', fromDate)
      .lte('forecast_date', toDate)
      .order('forecast_date', { ascending: true });

    if (error) {
      throw new Error(`weatherService.getWeatherRange failed: ${error.message}`);
    }
    return data;
  });
}

/** Fetches compact weather data for every peak on a date, without model payloads. */
export async function getMapWeatherSummary(forecastDate: string): Promise<MapWeatherSummary[]> {
  assertIsoDate(forecastDate, 'forecastDate');

  return mapSummaryCache.getOrLoad(forecastDate, async () => {
    const { data, error } = await supabase
      .from('weather_snapshots')
      .select('peak_id, forecast_date, fetched_at, temp_peak_min_c, temp_peak_max_c, temp_peak_day_c, temp_valley_day_c, wind_peak_day_kmh, gust_peak_day_kmh, wind_valley_day_kmh, gust_valley_day_kmh, wind_speed_max_kmh, wind_gust_max_kmh, precipitation_mm, snowfall_cm, cloud_position')
      .eq('forecast_date', forecastDate);

    if (error) {
      throw new Error(`weatherService.getMapWeatherSummary failed: ${error.message}`);
    }
    return data;
  });
}
