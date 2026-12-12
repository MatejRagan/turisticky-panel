import type { WeatherSnapshotRow } from '../types/database';

/** Snapshots older than this are reported as possibly outdated. */
export const STALE_AFTER_HOURS = 12;

/**
 * Wind chill (Environment Canada / US NWS 2001 formula).
 * Defined only for temperatures <= 10 °C and wind >= 4.8 km/h; otherwise null.
 */
export function windChillC(tempC: number | null, windKmh: number | null): number | null {
  if (tempC === null || windKmh === null || tempC > 10 || windKmh < 4.8) return null;
  const factor = windKmh ** 0.16;
  const result = 13.12 + 0.6215 * tempC - 11.37 * factor + 0.3965 * tempC * factor;
  return Math.round(result * 10) / 10;
}

export function agreementLabel(index: number | null): string {
  if (index === null) return 'nedostupná';
  if (index >= 75) return 'vysoká';
  if (index >= 50) return 'stredná';
  return 'nízka – predpoveď ber s rezervou';
}

export function isStale(fetchedAt: string, now: Date = new Date()): boolean {
  const fetched = new Date(fetchedAt).getTime();
  return Number.isNaN(fetched) || now.getTime() - fetched > STALE_AFTER_HOURS * 3_600_000;
}

/** Simple rule-of-thumb recommendations from daily forecast values. Thresholds are heuristics. */
export function recommendGear(
  weather: Pick<WeatherSnapshotRow,
    | 'temp_peak_min_c' | 'temp_peak_max_c' | 'temp_peak_day_c'
    | 'wind_speed_max_kmh' | 'wind_peak_day_kmh' | 'wind_gust_max_kmh' | 'gust_peak_day_kmh'
    | 'precipitation_mm' | 'snowfall_cm'
  >,
  exposureTier: 'forest' | 'ridge' | 'alpine',
): string[] {
  const temp = weather.temp_peak_day_c ?? weather.temp_peak_max_c ?? weather.temp_peak_min_c;
  const wind = weather.wind_peak_day_kmh ?? weather.wind_speed_max_kmh;
  const gust = weather.gust_peak_day_kmh ?? weather.wind_gust_max_kmh;
  const felt = windChillC(temp, wind) ?? temp;
  const gear = ['čelovka (vždy v batohu)'];

  if ((temp !== null && temp <= 0) || (weather.snowfall_cm ?? 0) >= 1) {
    gear.push(exposureTier === 'forest'
      ? 'protišmykové návleky (nesmeky)'
      : 'mačky / turistické retiazky a paličky');
  }
  if (felt !== null && felt <= 0) gear.push('čiapka, rukavice a teplá vrstva');
  if (felt !== null && felt <= -15) gear.push('kukla a termoska (silný windchill)');
  if ((weather.precipitation_mm ?? 0) >= 1) gear.push('nepremokavá bunda');
  if ((weather.snowfall_cm ?? 0) >= 5) gear.push('návleky na topánky (nový sneh)');
  if (Math.max(wind ?? 0, gust ?? 0) >= 40) gear.push('vetruodolná vrstva');

  return gear;
}
