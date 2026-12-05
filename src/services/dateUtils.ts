import type { IsoDate } from '../types/domain';

export const APP_TIME_ZONE = 'Europe/Bratislava';

const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses "YYYY-MM-DD" to UTC noon; throws on malformed or non-existent dates. */
export function parseIsoDate(date: IsoDate): Date {
  const match = ISO_DATE.exec(date);
  if (match) {
    const parsed = new Date(`${date}T12:00:00Z`);
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date)) return parsed;
  }
  throw new Error(`Neplatný dátum: "${date}" (očakáva sa RRRR-MM-DD).`);
}

/** Calendar date of an instant as seen in Slovakia. */
export function toLocalIsoDate(instant: Date): IsoDate {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function formatLocalTime(instant: Date): string {
  return new Intl.DateTimeFormat('sk-SK', {
    timeZone: APP_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  }).format(instant);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((parseIsoDate(to).getTime() - parseIsoDate(from).getTime()) / DAY_MS);
}
