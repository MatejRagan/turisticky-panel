/**
 * TypeScript models mirroring supabase/schema.sql (public schema).
 * Keep this file in sync with the schema: column names, nullability and
 * allowed values must match the database exactly.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

/** Mirrors the CHECK constraint on photo_reports.surface_condition. */
export type SurfaceCondition =
  | 'dry'
  | 'mud'
  | 'snow_patches'
  | 'continuous_snow'
  | 'ice'
  | 'mixed';

/** Mirrors the CHECK constraint on peaks.exposure_tier. */
export type ExposureTier = 'forest' | 'ridge' | 'alpine';

/** Mirrors the CHECK constraint on weather_snapshots.cloud_position. */
export type CloudPosition = 'clear' | 'above_clouds' | 'in_clouds' | 'below_clouds' | 'uncertain';

/** Mirrors the CHECK constraint on sync_runs.status. */
export type SyncRunStatus = 'running' | 'success' | 'partial' | 'failed';

// -----------------------------------------------------------------------------
// peaks
// -----------------------------------------------------------------------------

export type PeakRow = {
  id: string;
  slug: string;
  name: string;
  mountain_range: string;
  peak_elevation_m: number;
  valley_elevation_m: number;
  valley_lat: number | null;
  valley_lon: number | null;
  latitude: number;
  longitude: number;
  starting_point_name: string;
  ascent_minutes: number;
  descent_minutes: number;
  distance_km: number;
  /** 'MM-DD' or null (recurring annual closure window). */
  seasonal_closure_start: string | null;
  seasonal_closure_end: string | null;
  seasonal_closure_note: string | null;
  region: string | null;
  exposure_tier: ExposureTier;
  trailhead_name: string | null;
  trailhead_lat: number | null;
  trailhead_lon: number | null;
  temporary_closure_note: string | null;
  hero_image_url: string | null;
  hero_image_credit: string | null;
  hero_image_caption: string | null;
  fun_facts: Json;
  created_at: string;
  updated_at: string;
};

export type PeakInsert = {
  id?: string;
  slug: string;
  name: string;
  mountain_range: string;
  peak_elevation_m: number;
  valley_elevation_m: number;
  valley_lat?: number | null;
  valley_lon?: number | null;
  latitude: number;
  longitude: number;
  starting_point_name: string;
  ascent_minutes: number;
  descent_minutes: number;
  distance_km: number;
  seasonal_closure_start?: string | null;
  seasonal_closure_end?: string | null;
  seasonal_closure_note?: string | null;
  region?: string | null;
  exposure_tier?: ExposureTier;
  trailhead_name?: string | null;
  trailhead_lat?: number | null;
  trailhead_lon?: number | null;
  temporary_closure_note?: string | null;
  hero_image_url?: string | null;
  hero_image_credit?: string | null;
  hero_image_caption?: string | null;
  fun_facts?: Json;
  created_at?: string;
  updated_at?: string;
};

export type PeakUpdate = Partial<PeakInsert>;

// -----------------------------------------------------------------------------
// weather_snapshots
// -----------------------------------------------------------------------------

export type WeatherSnapshotRow = {
  id: string;
  peak_id: string;
  /** 'YYYY-MM-DD' */
  forecast_date: string;
  fetched_at: string;
  temp_peak_min_c: number | null;
  temp_peak_max_c: number | null;
  temp_valley_min_c: number | null;
  temp_valley_max_c: number | null;
  temp_peak_day_c: number | null;
  temp_valley_day_c: number | null;
  wind_peak_day_kmh: number | null;
  gust_peak_day_kmh: number | null;
  wind_valley_day_kmh: number | null;
  gust_valley_day_kmh: number | null;
  wind_speed_max_kmh: number | null;
  wind_gust_max_kmh: number | null;
  precipitation_mm: number | null;
  snowfall_cm: number | null;
  cloud_cover_pct: number | null;
  /** 0-100 agreement across ICON, ECMWF and GFS. */
  model_agreement_index: number | null;
  source_models: string[];
  raw_payload: Json | null;
  temp_inversion: boolean | null;
  cloud_position: CloudPosition | null;
  inversion_confidence: number | null;
};

export type WeatherSnapshotInsert = {
  id?: string;
  peak_id: string;
  forecast_date: string;
  fetched_at?: string;
  temp_peak_min_c?: number | null;
  temp_peak_max_c?: number | null;
  temp_valley_min_c?: number | null;
  temp_valley_max_c?: number | null;
  temp_peak_day_c?: number | null;
  temp_valley_day_c?: number | null;
  wind_peak_day_kmh?: number | null;
  gust_peak_day_kmh?: number | null;
  wind_valley_day_kmh?: number | null;
  gust_valley_day_kmh?: number | null;
  wind_speed_max_kmh?: number | null;
  wind_gust_max_kmh?: number | null;
  precipitation_mm?: number | null;
  snowfall_cm?: number | null;
  cloud_cover_pct?: number | null;
  model_agreement_index?: number | null;
  source_models?: string[];
  raw_payload?: Json | null;
  temp_inversion?: boolean | null;
  cloud_position?: CloudPosition | null;
  inversion_confidence?: number | null;
};

export type WeatherSnapshotUpdate = Partial<WeatherSnapshotInsert>;

// -----------------------------------------------------------------------------
// photo_reports
// -----------------------------------------------------------------------------

export type PhotoReportRow = {
  id: string;
  peak_id: string;
  image_path: string;
  image_url: string;
  /** 'YYYY-MM-DD' */
  taken_at: string;
  elevation_approx_m: number | null;
  surface_condition: SurfaceCondition;
  recommended_gear: string[];
  note: string | null;
  author_name: string;
  is_approved: boolean;
  created_at: string;
  /** Exact EXIF timestamp, when available. */
  taken_at_exact: string | null;
  exif_lat: number | null;
  exif_lon: number | null;
};

/**
 * Note: the RLS insert policy only allows rows with is_approved = true
 * (the column default), so clients should not set it to false.
 */
export type PhotoReportInsert = {
  id?: string;
  peak_id: string;
  image_path: string;
  image_url: string;
  taken_at: string;
  elevation_approx_m?: number | null;
  surface_condition: SurfaceCondition;
  recommended_gear?: string[];
  note?: string | null;
  author_name?: string;
  is_approved?: boolean;
  created_at?: string;
  taken_at_exact?: string | null;
  exif_lat?: number | null;
  exif_lon?: number | null;
};

export type PhotoReportUpdate = Partial<PhotoReportInsert>;

// -----------------------------------------------------------------------------
// webcams
// -----------------------------------------------------------------------------

export type WebcamRow = {
  id: string;
  peak_id: string;
  name: string;
  provider: string;
  stream_url: string;
  thumbnail_url: string | null;
  elevation_m: number | null;
  is_active: boolean;
  created_at: string;
};

export type WebcamInsert = {
  id?: string;
  peak_id: string;
  name: string;
  provider: string;
  stream_url: string;
  thumbnail_url?: string | null;
  elevation_m?: number | null;
  is_active?: boolean;
  created_at?: string;
};

export type WebcamUpdate = Partial<WebcamInsert>;

// -----------------------------------------------------------------------------
// sync_runs
// -----------------------------------------------------------------------------

export type SyncRunRow = {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: SyncRunStatus;
  peaks_total: number;
  peaks_succeeded: number;
  error_summary: string | null;
};

export type SyncRunInsert = {
  id?: string;
  started_at?: string;
  finished_at?: string | null;
  status?: SyncRunStatus;
  peaks_total?: number;
  peaks_succeeded?: number;
  error_summary?: string | null;
};

export type SyncRunUpdate = Partial<SyncRunInsert>;

// -----------------------------------------------------------------------------
// Database generic for supabase-js (createClient<Database>)
// -----------------------------------------------------------------------------

export type Database = {
  public: {
    Tables: {
      peaks: {
        Row: PeakRow;
        Insert: PeakInsert;
        Update: PeakUpdate;
        Relationships: [];
      };
      weather_snapshots: {
        Row: WeatherSnapshotRow;
        Insert: WeatherSnapshotInsert;
        Update: WeatherSnapshotUpdate;
        Relationships: [
          {
            foreignKeyName: 'weather_snapshots_peak_id_fkey';
            columns: ['peak_id'];
            isOneToOne: false;
            referencedRelation: 'peaks';
            referencedColumns: ['id'];
          },
        ];
      };
      photo_reports: {
        Row: PhotoReportRow;
        Insert: PhotoReportInsert;
        Update: PhotoReportUpdate;
        Relationships: [
          {
            foreignKeyName: 'photo_reports_peak_id_fkey';
            columns: ['peak_id'];
            isOneToOne: false;
            referencedRelation: 'peaks';
            referencedColumns: ['id'];
          },
        ];
      };
      webcams: {
        Row: WebcamRow;
        Insert: WebcamInsert;
        Update: WebcamUpdate;
        Relationships: [
          {
            foreignKeyName: 'webcams_peak_id_fkey';
            columns: ['peak_id'];
            isOneToOne: false;
            referencedRelation: 'peaks';
            referencedColumns: ['id'];
          },
        ];
      };
      sync_runs: {
        Row: SyncRunRow;
        Insert: SyncRunInsert;
        Update: SyncRunUpdate;
        Relationships: [];
      };
    };
    Views: {
      latest_peak_photos: {
        Row: Pick<PhotoReportRow, 'peak_id' | 'taken_at' | 'taken_at_exact'>;
        Relationships: [];
      };
    };
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
