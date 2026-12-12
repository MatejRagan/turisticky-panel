import type { ExposureTier, PeakRow, WeatherSnapshotRow } from '../types/database';
import type { ClosureResult, IsoDate } from '../types/domain';
import { addDays, toLocalIsoDate } from './dateUtils';
import { isStale, recommendGear, windChillC } from './weatherInsightsService';

export type DecisionStatus = 'green' | 'orange' | 'red' | 'closed' | 'unknown';

export interface PeakDecision {
  status: DecisionStatus;
  reasons: string[];
  recommendedGear: string[];
}

type DecisionPeak = Pick<PeakRow, 'exposure_tier'>;
type DecisionWeather = Pick<
  WeatherSnapshotRow,
  | 'fetched_at'
  | 'temp_peak_min_c'
  | 'temp_peak_max_c'
  | 'temp_peak_day_c'
  | 'wind_peak_day_kmh'
  | 'gust_peak_day_kmh'
  | 'wind_speed_max_kmh'
  | 'wind_gust_max_kmh'
  | 'precipitation_mm'
  | 'snowfall_cm'
  | 'cloud_position'
>;

const WIND_LIMITS: Record<ExposureTier, { orange: number; red: number }> = {
  forest: { orange: 45, red: 70 },
  ridge: { orange: 35, red: 60 },
  alpine: { orange: 25, red: 45 },
};
const GUST_LIMITS: Record<ExposureTier, { orange: number; red: number }> = {
  forest: { orange: 65, red: 90 },
  ridge: { orange: 55, red: 80 },
  alpine: { orange: 45, red: 70 },
};

function uniqueReasons(reasons: string[]): string[] {
  return [...new Set(reasons)].slice(0, 3);
}

/** Calculates a client-side hiking verdict; no decision is persisted. */
export function evaluatePeakCondition(
  peak: DecisionPeak,
  weather: DecisionWeather | null,
  closure: ClosureResult,
  latestPhotoAgeDays: number | null,
  now: Date = new Date(),
): PeakDecision {
  if (closure.status === 'closed') {
    return { status: 'closed', reasons: ['Chodník je v tomto termíne sezónne uzavretý.'], recommendedGear: [] };
  }
  if (!weather || isStale(weather.fetched_at, now)) {
    return { status: 'unknown', reasons: ['Aktuálna predpoveď chýba alebo je staršia ako 12 hodín.'], recommendedGear: [] };
  }
  if (
    (weather.temp_peak_day_c ?? weather.temp_peak_max_c ?? weather.temp_peak_min_c) === null
    || (weather.wind_peak_day_kmh ?? weather.wind_speed_max_kmh) === null
       && (weather.gust_peak_day_kmh ?? weather.wind_gust_max_kmh) === null
    || weather.precipitation_mm === null
    || weather.snowfall_cm === null
  ) {
    return { status: 'unknown', reasons: ['Predpoveď nemá kľúčové údaje o teplote, vetre alebo zrážkach.'], recommendedGear: [] };
  }

  const reasons: string[] = [];
  const gear: string[] = recommendGear(weather, peak.exposure_tier);
  const limits = WIND_LIMITS[peak.exposure_tier];
  const gustLimits = GUST_LIMITS[peak.exposure_tier];
  const wind = weather.wind_peak_day_kmh ?? weather.wind_speed_max_kmh;
  const gust = weather.gust_peak_day_kmh ?? weather.wind_gust_max_kmh;
  const temp = weather.temp_peak_day_c ?? weather.temp_peak_max_c ?? weather.temp_peak_min_c;
  const precipitation = weather.precipitation_mm;
  const snowfall = weather.snowfall_cm;
  let status: DecisionStatus = 'green';

  if ((wind !== null && wind >= limits.red) || (gust !== null && gust >= gustLimits.red)) {
    status = 'red';
    reasons.push('Silný vietor alebo nárazy sú na tomto vrchu nebezpečné.');
  } else if ((wind !== null && wind >= limits.orange) || (gust !== null && gust >= gustLimits.orange)) {
    status = 'orange';
    reasons.push('Na exponovanom úseku očakávaj silnejší vietor.');
  }

  if (precipitation !== null && precipitation >= 15) {
    status = 'red';
    reasons.push('Očakávajú sa výdatné zrážky.');
  } else if (precipitation !== null && precipitation >= 5 && status === 'green') {
    status = 'orange';
    reasons.push('Počas túry sa očakávajú zrážky.');
  }

  const winterConditions = (temp !== null && temp <= 0) || (snowfall !== null && snowfall >= 1);
  if (winterConditions && status === 'green') reasons.push('Zimné podmienky: pribaľ vhodnú protišmykovú výbavu a teplé vrstvy.');
  if (temp !== null && wind !== null && (windChillC(temp, wind) ?? temp) <= -15) {
    status = 'red';
    reasons.push('Veľmi nízky windchill zvyšuje riziko omrzlín.');
  }
  void latestPhotoAgeDays;

  if (reasons.length === 0) reasons.push('Podľa dostupných údajov sú podmienky priaznivé.');
  if (weather.cloud_position === 'uncertain' || weather.cloud_position === null) {
    reasons.push('Poloha oblačnosti nie je spoľahlivo známa.');
  }
  return { status, reasons: uniqueReasons(reasons), recommendedGear: gear };
}

/** Selects today before 15:00 in Europe/Bratislava, tomorrow from 15:00 onward. */
export function getDefaultForecastDate(now: Date = new Date()): IsoDate {
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Bratislava',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(now));
  const today = toLocalIsoDate(now);
  return hour < 15 ? today : addDays(today, 1);
}
