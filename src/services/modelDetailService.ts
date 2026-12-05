import type { Json } from '../types/database';
import type { ModelDetail, ModelValueKey } from '../types/domain';

const VALUE_KEYS: readonly ModelValueKey[] = [
  'temp_peak_min',
  'temp_peak_max',
  'temp_valley_min',
  'temp_valley_max',
  'wind_max',
  'gust_max',
  'precip',
  'snow',
  'cloud',
];

const MODEL_NAMES: Record<string, string> = {
  icon_seamless: 'ICON',
  ecmwf_ifs025: 'ECMWF',
  gfs_seamless: 'GFS',
};

function isObject(value: Json | undefined): value is { [key: string]: Json | undefined } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reads per-model values from weather_snapshots.raw_payload (written by scripts/syncWeather.ts). */
export function parseModelDetails(payload: Json | null): ModelDetail[] {
  const root = payload ?? undefined;
  if (!isObject(root)) return [];
  const models = root.models;
  if (!isObject(models)) return [];

  return Object.entries(models).flatMap(([id, raw]) => {
    if (!isObject(raw)) return [];
    const values = {} as Record<ModelValueKey, number | null>;
    for (const key of VALUE_KEYS) {
      const value = raw[key];
      values[key] = typeof value === 'number' ? value : null;
    }
    return [{ id, name: MODEL_NAMES[id] ?? id, values }];
  });
}
