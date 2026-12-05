import type { ClosureResult, IsoDate } from '../types/domain';
import { parseIsoDate } from './dateUtils';

const MONTH_DAY = /^\d{2}-\d{2}$/;

function isMonthDay(value: string): boolean {
  if (!MONTH_DAY.test(value)) return false;
  try {
    parseIsoDate(`2024-${value}`); // leap year, so "02-29" is accepted
    return true;
  } catch {
    return false;
  }
}

/**
 * Evaluates a yearly closure window (both bounds inclusive, "MM-DD").
 * A window with from > to wraps around New Year, e.g. 11-01 .. 06-14.
 */
export function evaluateClosure(date: IsoDate, from: string | null, to: string | null): ClosureResult {
  parseIsoDate(date);
  if (from === null && to === null) return { status: 'not-recorded' };
  if (from === null || to === null || !isMonthDay(from) || !isMonthDay(to)) {
    return { status: 'invalid' };
  }

  const year = Number(date.slice(0, 4));
  const monthDay = date.slice(5);
  const wraps = from > to;
  const closed = wraps ? monthDay >= from || monthDay <= to : monthDay >= from && monthDay <= to;

  if (!closed) {
    const nextYear = monthDay > from ? year + 1 : year;
    return { status: 'open', nextClosureFrom: `${nextYear}-${from}` };
  }

  const startYear = wraps && monthDay <= to ? year - 1 : year;
  const endYear = wraps ? startYear + 1 : startYear;
  return { status: 'closed', closedFrom: `${startYear}-${from}`, closedUntil: `${endYear}-${to}` };
}
