import type { IsoDate, Selection } from '../types/domain';
import { addDays, toLocalIsoDate } from './dateUtils';

/** Must match FORECAST_DAYS in scripts/syncWeather.ts. */
export const FORECAST_DAYS = 7;

export function getSelectableDates(now: Date = new Date()): IsoDate[] {
  const today = toLocalIsoDate(now);
  return Array.from({ length: FORECAST_DAYS }, (_, i) => addDays(today, i));
}

/** Reads "?vrch=<slug>&datum=<YYYY-MM-DD>"; dates outside the forecast window fall back to today. */
export function parseSelection(search: string, dates: IsoDate[], defaultDate: IsoDate = dates[0]): Selection {
  const params = new URLSearchParams(search);
  const date = params.get('datum');
  return {
    peakSlug: params.get('vrch'),
    date: date && dates.includes(date) ? date : defaultDate,
  };
}

export function toSearch({ peakSlug, date }: Selection): string {
  const params = new URLSearchParams();
  if (peakSlug) params.set('vrch', peakSlug);
  params.set('datum', date);
  return `?${params.toString()}`;
}
