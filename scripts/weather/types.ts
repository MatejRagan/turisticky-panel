import type { evaluateInversion, InversionInput, PressureLevel } from '../../src/services/inversionService';

export const API_URL = 'https://api.open-meteo.com/v1/forecast';
export const MODELS = ['icon_seamless', 'ecmwf_ifs025', 'gfs_seamless'] as const;
export type ModelId = (typeof MODELS)[number];

export const TIMEZONE = 'Europe/Bratislava';
export const FORECAST_DAYS = 7;
export const INVERSION_DAYS = 4;
export const POINTS_PER_BATCH = 24;
export const MAX_CONCURRENT_REQUESTS = 1;
export const MAX_ATTEMPTS = 5;
export const REQUEST_TIMEOUT_MS = 20_000;
export const REQUEST_DELAY_MS = 2_000;
export const RATE_LIMIT_RETRY_DELAY_MS = 15_000;
export const BATCH_DELAY_MS = 2_000;

export const DAILY_VARIABLES = [
  'temperature_2m_max',
  'temperature_2m_min',
  'wind_speed_10m_max',
  'wind_gusts_10m_max',
  'precipitation_sum',
  'snowfall_sum',
] as const;

export const CORE_HOURLY_VARIABLES = [
  'cloud_cover',
  'temperature_2m',
  'wind_speed_10m',
  'wind_gusts_10m',
] as const;

export const PROFILE_HOURLY_VARIABLES = [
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

export const PRESSURE_LEVELS: readonly PressureLevel[] = ['925', '850', '700'];

export type Series = (number | null)[];

export interface PeakRef {
  id: string;
  slug: string;
  latitude: number;
  longitude: number;
  peak_elevation_m: number;
  valley_elevation_m: number;
  valley_lat: number | null;
  valley_lon: number | null;
}

export interface LocationPoint {
  peak: PeakRef;
  kind: 'peak' | 'valley';
  elevation: number;
}

export interface DayValues {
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

export interface ModelDayResult {
  model: ModelId;
  values: DayValues;
  inversion: ReturnType<typeof evaluateInversion> | null;
}

export interface BatchModelResult {
  batchIndex: number;
  model: ModelId;
  valuesByPeak: Map<string, Map<string, DayValues>>;
  errors: string[];
}

export class OpenMeteoError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'OpenMeteoError';
    this.status = status;
  }
}
