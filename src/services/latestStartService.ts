import { getTimes } from 'suncalc';
import type { LatestStartInput, LatestStartResult } from '../types/domain';
import { parseIsoDate } from './dateUtils';

export const DEFAULT_SAFETY_RESERVE_MIN = 60;
export const DEFAULT_VALLEY_RESERVE_MIN = 30;

const MINUTE_MS = 60_000;

function assertMinutes(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Neplatná hodnota "${name}": ${value}.`);
  }
}

function requireSunTime(value: Date | null): Date {
  if (!value) throw new Error('Časy slnka sa pre túto polohu nedajú vypočítať.');
  return value;
}

/** latest start = darkness - (ascent + descent) - reserves */
export function calculateLatestStart(input: LatestStartInput): LatestStartResult {
  const {
    date,
    latitude,
    longitude,
    ascentMinutes,
    descentMinutes,
    safetyReserveMinutes = DEFAULT_SAFETY_RESERVE_MIN,
    valleyReserveMinutes = DEFAULT_VALLEY_RESERVE_MIN,
    darknessLimit = 'sunset',
  } = input;

  assertMinutes(ascentMinutes, 'výstup');
  assertMinutes(descentMinutes, 'zostup');
  assertMinutes(safetyReserveMinutes, 'rezerva');
  assertMinutes(valleyReserveMinutes, 'rezerva pre dolinu');
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) {
    throw new Error('Neplatné GPS súradnice.');
  }

  // Observer height is left at 0 on purpose: a raised horizon would delay sunset.
  const times = getTimes(parseIsoDate(date), latitude, longitude);
  const sunrise = requireSunTime(times.sunrise);
  const sunset = requireSunTime(times.sunset);
  const civilDusk = requireSunTime(times.dusk);

  const darknessAt = darknessLimit === 'sunset' ? sunset : civilDusk;
  const hikeMinutes = ascentMinutes + descentMinutes;
  const reserveMinutes = safetyReserveMinutes + valleyReserveMinutes;
  const latestStart = new Date(darknessAt.getTime() - (hikeMinutes + reserveMinutes) * MINUTE_MS);

  return {
    status: latestStart < sunrise ? 'before-sunrise' : 'ok',
    latestStart,
    sunrise,
    sunset,
    civilDusk,
    darknessAt,
    hikeMinutes,
    reserveMinutes,
  };
}
