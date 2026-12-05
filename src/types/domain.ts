/** Calendar date in "YYYY-MM-DD" form. */
export type IsoDate = string;

export type DarknessLimit = 'sunset' | 'civilDusk';

export interface LatestStartInput {
  date: IsoDate;
  latitude: number;
  longitude: number;
  ascentMinutes: number;
  descentMinutes: number;
  /** General buffer for breaks and delays. */
  safetyReserveMinutes?: number;
  /** Extra buffer because forest and valley get dark earlier than the computed horizon. */
  valleyReserveMinutes?: number;
  darknessLimit?: DarknessLimit;
}

export type LatestStartStatus =
  /** Latest start is after sunrise. */
  | 'ok'
  /** The hike does not fit into daylight: it requires starting before sunrise. */
  | 'before-sunrise';

export interface LatestStartResult {
  status: LatestStartStatus;
  latestStart: Date;
  sunrise: Date;
  sunset: Date;
  civilDusk: Date;
  darknessAt: Date;
  hikeMinutes: number;
  reserveMinutes: number;
}

export type ClosureResult =
  /** No closure window stored. This does NOT guarantee that the trail is open. */
  | { status: 'not-recorded' }
  /** Only one bound is stored or the format is invalid. */
  | { status: 'invalid' }
  | { status: 'closed'; closedFrom: IsoDate; closedUntil: IsoDate }
  | { status: 'open'; nextClosureFrom: IsoDate };

export type PhotoFreshness = 'fresh' | 'recent' | 'archived' | 'unknown';

export interface PhotoAge {
  freshness: PhotoFreshness;
  /** Whole calendar days in Europe/Bratislava; null when the timestamp is unusable. */
  ageDays: number | null;
  showWarning: boolean;
  label: string;
}
