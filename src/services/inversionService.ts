import type { CloudPosition } from '../types/database';

export type PressureLevel = '925' | '850' | '700';

export interface AtmosphericProfile {
  temperatureC: Record<PressureLevel, number | null>;
  relativeHumidityPct: Record<PressureLevel, number | null>;
}

export interface InversionInput {
  peakElevationM: number;
  valleyElevationM: number;
  peak: AtmosphericProfile;
  valley: AtmosphericProfile;
  cloudCoverPct: { low: number | null; mid: number | null; high: number | null };
}

export interface InversionResult {
  tempInversion: boolean | null;
  cloudPosition: CloudPosition;
  confidence: number | null;
}

const LEVELS: readonly PressureLevel[] = ['925', '850', '700'];
const LEVEL_ELEVATION_M: Record<PressureLevel, number> = { '925': 750, '850': 1450, '700': 3000 };

function nearestLevel(elevationM: number): PressureLevel {
  return LEVELS.reduce((nearest, level) =>
    Math.abs(LEVEL_ELEVATION_M[level] - elevationM) < Math.abs(LEVEL_ELEVATION_M[nearest] - elevationM)
      ? level
      : nearest,
  );
}

function classifyCloudPosition(input: InversionInput): CloudPosition {
  const cloudValues = Object.values(input.cloudCoverPct);
  if (cloudValues.some((value) => value === null)) return 'uncertain';
  if (cloudValues.every((value) => value !== null && value <= 15)) return 'clear';
  if (!cloudValues.some((value) => value !== null && value >= 35)) return 'uncertain';

  const peakLevelIndex = LEVELS.indexOf(nearestLevel(input.peakElevationM));
  const peakHumidity = input.peak.relativeHumidityPct[LEVELS[peakLevelIndex]];
  if (peakHumidity !== null && peakHumidity >= 85) return 'in_clouds';

  const lowerLevels = LEVELS.slice(0, peakLevelIndex);
  const lowerMoisture = lowerLevels.some((level) => {
    const humidity = input.peak.relativeHumidityPct[level];
    return humidity !== null && humidity >= 85;
  });
  const valleyHumidity = input.valley.relativeHumidityPct[nearestLevel(input.valleyElevationM)];
  if ((peakHumidity === null || peakHumidity <= 75) && (lowerMoisture || (valleyHumidity !== null && valleyHumidity >= 85))) {
    return 'above_clouds';
  }

  const higherLevels = LEVELS.slice(peakLevelIndex + 1);
  if (
    (peakHumidity === null || peakHumidity <= 75) &&
    higherLevels.some((level) => {
      const humidity = input.peak.relativeHumidityPct[level];
      return humidity !== null && humidity >= 85;
    })
  ) {
    return 'below_clouds';
  }

  return 'uncertain';
}

export function evaluateInversion(input: InversionInput): InversionResult {
  let validPairs = 0;
  let hasInversion = false;

  const pairCount = input.peakElevationM < 1300 ? 1 : LEVELS.length - 1;
  for (let index = 0; index < pairCount; index += 1) {
    const lowerLevel = LEVELS[index];
    const higherLevel = LEVELS[index + 1];
    const lowerTemperature = input.peak.temperatureC[lowerLevel];
    const higherTemperature = input.peak.temperatureC[higherLevel];
    if (lowerTemperature === null || higherTemperature === null) continue;
    validPairs += 1;
    if (higherTemperature - lowerTemperature >= 0.5) hasInversion = true;
  }

  const cloudPosition = classifyCloudPosition(input);
  const temperatureConfidence = validPairs === 0 ? null : validPairs === 2 ? 85 : 60;
  const confidence = temperatureConfidence === null
    ? null
    : cloudPosition === 'uncertain'
      ? Math.min(temperatureConfidence, 40)
      : temperatureConfidence;
  return {
    tempInversion: validPairs === 0 ? null : hasInversion,
    cloudPosition,
    confidence,
  };
}
