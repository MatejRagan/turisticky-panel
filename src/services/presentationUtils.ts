import type { ExposureTier, PeakRow, WeatherSnapshotRow } from '../types/database';
import type { DecisionStatus } from './decisionEngine';

export const STATUS_COLORS: Record<DecisionStatus, string> = {
  green: '#347a50',
  orange: '#b56b32',
  red: '#a63d42',
  closed: '#48535b',
  unknown: '#79838a',
};

export const STATUS_LABELS: Record<DecisionStatus, string> = {
  green: 'Vhodné podmienky',
  orange: 'Zvýšená opatrnosť',
  red: 'Nevhodné podmienky',
  closed: 'Uzavretý chodník',
  unknown: 'Chýbajúce alebo staré údaje',
};

export const STATUS_SHORT_LABELS: Record<DecisionStatus, string> = {
  green: 'Vhodné',
  orange: 'Opatrnosť',
  red: 'Nevhodné',
  closed: 'Uzavreté',
  unknown: 'Bez dát',
};

export const CLOUD_SUMMARIES: Record<NonNullable<WeatherSnapshotRow['cloud_position']>, string> = {
  clear: 'Jasná obloha – dobrá šanca na výhľady',
  above_clouds: 'Vrchol nad oblakmi – šanca na slnko a výhľady',
  in_clouds: 'Vrchol v hmle alebo oblačnosti',
  below_clouds: 'Oblačnosť je nad vrcholom',
  uncertain: 'Nejednoznačná oblačnosť – modely sa nezhodujú',
};

export const TERRAIN_LABELS: Record<ExposureTier, string> = {
  forest: 'Lesný vrch',
  ridge: 'Hrebeň',
  alpine: 'Vysokohorský terén',
};

export function formatTemperature(value: number | null | undefined, emptyFallback = '–°'): string {
  return value === null || value === undefined
    ? emptyFallback
    : `${value.toLocaleString('sk-SK', { maximumFractionDigits: 1 })}°`;
}

export function formatWindPair(value: number | null, gust: number | null): string | null {
  if (value === null && gust === null) return null;
  return `${value === null ? '–' : Math.round(value)} / ${gust === null ? '–' : Math.round(gust)} km/h`;
}

export function formatTempRange(min: number | null, max: number | null): string {
  return `${min === null ? '–' : Math.round(min)}° / ${max === null ? '–' : Math.round(max)}°`;
}

export function extractPeakFunFacts(value: PeakRow['fun_facts']): { title: string; text: string }[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((fact) => {
    if (typeof fact !== 'object' || fact === null || Array.isArray(fact)) return [];
    const title = fact.title;
    const text = fact.text;
    return typeof title === 'string' && typeof text === 'string' ? [{ title, text }] : [];
  }).slice(0, 5);
}

export function mapyComPeakUrl(peak: Pick<PeakRow, 'latitude' | 'longitude'>): string {
  return `https://mapy.com/turisticka?x=${peak.longitude}&y=${peak.latitude}&z=14&source=coor&id=${peak.longitude}%2C${peak.latitude}`;
}
