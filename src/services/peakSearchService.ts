import type { PeakRow } from '../types/database';

const DEFAULT_RESULT_LIMIT = 8;

/** Makes Slovak names searchable without case or diacritic differences. */
export function normalizePeakSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('sk-SK')
    .trim();
}

/** Searches only the peaks already loaded by the application. */
export function searchPeaks(
  peaks: readonly PeakRow[],
  query: string,
  limit: number = DEFAULT_RESULT_LIMIT,
): PeakRow[] {
  const terms = normalizePeakSearchText(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0 || limit <= 0) return [];

  return peaks
    .filter((peak) => {
      const searchableText = normalizePeakSearchText(
        `${peak.name} ${peak.mountain_range} ${peak.region ?? ''}`,
      );
      return terms.every((term) => searchableText.includes(term));
    })
    .slice(0, limit);
}
