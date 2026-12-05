import type { PeakRow } from '../types/database';
import type { PeakDecision } from './decisionEngine';

export interface PeakMapProperties {
  id: string;
  slug: string;
  name: string;
  mountainRange: string;
  elevationM: number;
  decision: PeakDecision;
}

export interface PeakMapFeature {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [longitude: number, latitude: number] };
  properties: PeakMapProperties;
}

export interface PeakMapFeatureCollection {
  type: 'FeatureCollection';
  features: PeakMapFeature[];
}

/** Converts domain data to Leaflet-independent GeoJSON-like features. */
export function toPeakFeatureCollection(
  peaks: PeakRow[],
  decisions: ReadonlyMap<string, PeakDecision>,
): PeakMapFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: peaks.flatMap((peak) => {
      const decision = decisions.get(peak.id);
      if (!decision) return [];
      return [{
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [peak.longitude, peak.latitude] as [number, number] },
        properties: {
          id: peak.id,
          slug: peak.slug,
          name: peak.name,
          mountainRange: peak.mountain_range,
          elevationM: peak.peak_elevation_m,
          decision,
        },
      }];
    }),
  };
}
