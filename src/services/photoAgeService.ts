import type { PhotoAge } from '../types/domain';
import { daysBetween, toLocalIsoDate } from './dateUtils';

/** Traffic light thresholds from PROJECT_SPEC.md, section 4.C. */
export const FRESH_MAX_DAYS = 3;
export const RECENT_MAX_DAYS = 7;
/** Older reports are archived and shown with a warning. */
export const ARCHIVE_AFTER_DAYS = 14;

const UNKNOWN: PhotoAge = {
  freshness: 'unknown',
  ageDays: null,
  showWarning: true,
  label: 'Dátum fotografie nie je známy',
};

function describeAge(days: number): string {
  if (days === 0) return 'Dnes';
  if (days === 1) return 'Včera';
  return `Pred ${days} dňami`;
}

/** Accepts "YYYY-MM-DD" or a full ISO timestamp. */
export function evaluatePhotoAge(takenAt: string | null, now: Date = new Date()): PhotoAge {
  if (!takenAt) return UNKNOWN;

  let takenDate = takenAt;
  if (takenAt.length > 10) {
    const instant = new Date(takenAt);
    if (Number.isNaN(instant.getTime())) return UNKNOWN;
    takenDate = toLocalIsoDate(instant);
  }

  let ageDays: number;
  try {
    ageDays = daysBetween(takenDate, toLocalIsoDate(now));
  } catch {
    return UNKNOWN;
  }
  if (ageDays < 0) return UNKNOWN; // a date in the future cannot be trusted

  if (ageDays <= FRESH_MAX_DAYS) {
    return { freshness: 'fresh', ageDays, showWarning: false, label: describeAge(ageDays) };
  }
  if (ageDays <= RECENT_MAX_DAYS) {
    return { freshness: 'recent', ageDays, showWarning: false, label: describeAge(ageDays) };
  }
  if (ageDays <= ARCHIVE_AFTER_DAYS) {
    return { freshness: 'old', ageDays, showWarning: false, label: describeAge(ageDays) };
  }
  return {
    freshness: 'archived',
    ageDays,
    showWarning: true,
    label: `${describeAge(ageDays)} – podmienky sa mohli zmeniť`,
  };
}
