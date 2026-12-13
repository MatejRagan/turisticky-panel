-- =============================================================================
-- Rozhodovací panel pred túrou - Supabase Schema (MVP)
-- =============================================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. TABLES
-- =============================================================================

-- Core catalog of Slovak peaks
create table if not exists public.peaks (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  mountain_range text not null,
  peak_elevation_m integer not null check (peak_elevation_m > 0),
  valley_elevation_m integer not null check (valley_elevation_m >= 0 and valley_elevation_m < peak_elevation_m),
  valley_lat double precision check (valley_lat between -90 and 90),
  valley_lon double precision check (valley_lon between -180 and 180),
  constraint peaks_valley_coordinates_pair_check
    check ((valley_lat is null) = (valley_lon is null)),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  starting_point_name text not null,
  ascent_minutes integer not null check (ascent_minutes > 0),
  descent_minutes integer not null check (descent_minutes > 0),
  distance_km numeric(5, 2) not null check (distance_km > 0),
  -- Format 'MM-DD' (e.g., '11-01' to '06-14') for recurring annual closures
  seasonal_closure_start text check (seasonal_closure_start ~ '^\d{2}-\d{2}$'),
  seasonal_closure_end text check (seasonal_closure_end ~ '^\d{2}-\d{2}$'),
  seasonal_closure_note text,
  hero_image_url text,
  hero_image_credit text,
  hero_image_caption text,
  fun_facts jsonb not null default '[]'::jsonb
    check (jsonb_typeof(fun_facts) = 'array' and jsonb_array_length(fun_facts) <= 5
      and not jsonb_path_exists(fun_facts, '$[*] ? (@.type() != "object" || !exists(@.title) || @.title.type() != "string" || !exists(@.text) || @.text.type() != "string")')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Unified daily weather snapshots synced by background worker
create table if not exists public.weather_snapshots (
  id uuid primary key default gen_random_uuid(),
  peak_id uuid not null references public.peaks(id) on delete cascade,
  forecast_date date not null,
  fetched_at timestamptz not null default now(),
  temp_peak_min_c numeric(4, 1),
  temp_peak_max_c numeric(4, 1),
  temp_valley_min_c numeric(4, 1),
  temp_valley_max_c numeric(4, 1),
  temp_peak_day_c numeric(4, 1),
  temp_valley_day_c numeric(4, 1),
  wind_peak_day_kmh numeric(5, 1),
  gust_peak_day_kmh numeric(5, 1),
  wind_valley_day_kmh numeric(5, 1),
  gust_valley_day_kmh numeric(5, 1),
  wind_speed_max_kmh numeric(5, 1),
  wind_gust_max_kmh numeric(5, 1),
  precipitation_mm numeric(5, 1),
  snowfall_cm numeric(5, 1),
  cloud_cover_pct integer check (cloud_cover_pct between 0 and 100),
  -- 0-100 score representing agreement across weather models (ICON, ECMWF, GFS)
  model_agreement_index integer check (model_agreement_index between 0 and 100),
  source_models text[] not null default '{}',
  raw_payload jsonb,
  unique (peak_id, forecast_date)
);

-- Community / archive terrain photo reports
create table if not exists public.photo_reports (
  id uuid primary key default gen_random_uuid(),
  peak_id uuid not null references public.peaks(id) on delete cascade,
  image_path text not null check (
    char_length(trim(image_path)) > 0
    and image_path ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(webp|jpg)$'
  ),
  image_url text not null check (
    char_length(trim(image_url)) > 0
    and image_url ~ '^https://[^[:space:]]+/storage/v1/object/public/terrain-photos/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(webp|jpg)$'
  ),
  taken_at date not null check (taken_at >= date '2000-01-01' and taken_at <= (current_date + interval '1 day')::date),
  elevation_approx_m integer check (elevation_approx_m > 0),
  surface_condition text not null check (
    surface_condition in ('dry', 'mud', 'snow_patches', 'continuous_snow', 'ice', 'mixed')
  ),
  recommended_gear text[] not null default '{}' check (cardinality(recommended_gear) <= 10),
  note text check (note is null or char_length(note) <= 500),
  author_name text not null default 'Anonym' check (char_length(trim(author_name)) between 1 and 80),
  is_approved boolean not null default true,
  created_at timestamptz not null default now()
);

-- External live webcams linked to peaks
create table if not exists public.webcams (
  id uuid primary key default gen_random_uuid(),
  peak_id uuid not null references public.peaks(id) on delete cascade,
  name text not null,
  provider text not null,
  stream_url text not null,
  thumbnail_url text,
  elevation_m integer check (elevation_m > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 2. INDEXES
-- =============================================================================

create index if not exists idx_peaks_mountain_range
  on public.peaks (mountain_range);

create index if not exists idx_weather_snapshots_forecast_date
  on public.weather_snapshots (forecast_date);

create index if not exists idx_photo_reports_peak_taken_at
  on public.photo_reports (peak_id, taken_at desc);

create index if not exists idx_photo_reports_approved
  on public.photo_reports (peak_id, is_approved)
  where is_approved = true;

create index if not exists idx_webcams_peak_active
  on public.webcams (peak_id)
  where is_active = true;

-- =============================================================================
-- 3. UPDATED_AT TRIGGER FOR PEAKS
-- =============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_peaks_set_updated_at on public.peaks;
create trigger trg_peaks_set_updated_at
  before update on public.peaks
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 4. ROW LEVEL SECURITY (RLS)
-- =============================================================================

alter table public.peaks enable row level security;
alter table public.weather_snapshots enable row level security;
alter table public.photo_reports enable row level security;
alter table public.webcams enable row level security;

-- peaks: public read-only (writes strictly via service_role)
drop policy if exists "Public can read peaks" on public.peaks;
create policy "Public can read peaks"
  on public.peaks
  for select
  to anon, authenticated
  using (true);

-- weather_snapshots: public read-only (writes strictly via service_role)
drop policy if exists "Public can read weather snapshots" on public.weather_snapshots;
create policy "Public can read weather snapshots"
  on public.weather_snapshots
  for select
  to anon, authenticated
  using (true);

-- webcams: public can read active webcams only (writes strictly via service_role)
drop policy if exists "Public can read active webcams" on public.webcams;
create policy "Public can read active webcams"
  on public.webcams
  for select
  to anon, authenticated
  using (is_active = true);

-- photo_reports: public can read approved reports and submit new ones
drop policy if exists "Public can read approved photo reports" on public.photo_reports;
create policy "Public can read approved photo reports"
  on public.photo_reports
  for select
  to anon, authenticated
  using (is_approved = true);

drop policy if exists "Public can insert photo reports" on public.photo_reports;
create policy "Public can insert photo reports"
  on public.photo_reports
  for insert
  to anon, authenticated
  with check (is_approved = true);

-- =============================================================================
-- 5. STORAGE BUCKET & STORAGE RLS POLICIES (terrain-photos)
-- =============================================================================

-- 2 MB limit = 2 * 1024 * 1024 = 2097152 bytes, strictly WebP and JPEG
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'terrain-photos',
  'terrain-photos',
  true,
  2097152,
  array['image/webp', 'image/jpeg']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public read access to terrain-photos bucket
drop policy if exists "Public can view terrain photos" on storage.objects;
create policy "Public can view terrain photos"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'terrain-photos');

-- Public upload access to terrain-photos bucket (no overwrite/delete for anon)
drop policy if exists "Public can upload terrain photos" on storage.objects;
create policy "Public can upload terrain photos"
  on storage.objects
  for insert
  to anon, authenticated
  with check (bucket_id = 'terrain-photos');

-- The section below mirrors supabase/migrations/002_map_inversion_scaling.sql
-- =============================================================================
-- 002: map-first scaling + inversion fields + sync monitoring
-- Backward compatible and idempotent: only adds columns and one table.
-- =============================================================================

begin;

-- peaks ----------------------------------------------------------------------
alter table public.peaks
  add column if not exists region text,
  add column if not exists exposure_tier text not null default 'ridge'
    check (exposure_tier in ('forest', 'ridge', 'alpine')),
  add column if not exists trailhead_name text,
  add column if not exists trailhead_lat double precision
    check (trailhead_lat between -90 and 90),
  add column if not exists trailhead_lon double precision
    check (trailhead_lon between -180 and 180),
  add column if not exists temporary_closure_note text;

-- weather_snapshots ----------------------------------------------------------
alter table public.weather_snapshots
  add column if not exists temp_inversion boolean,
  add column if not exists cloud_position text
    check (cloud_position in ('clear', 'above_clouds', 'in_clouds', 'below_clouds', 'uncertain')),
  add column if not exists inversion_confidence smallint
    check (inversion_confidence between 0 and 100);

-- photo_reports --------------------------------------------------------------
-- "taken_at" (date, not null) already exists and stays untouched;
-- the optional EXIF timestamp gets its own column.
alter table public.photo_reports
  add column if not exists taken_at_exact timestamptz,
  add column if not exists exif_lat double precision
    check (exif_lat between -90 and 90),
  add column if not exists exif_lon double precision
    check (exif_lon between -180 and 180);

-- sync_runs ------------------------------------------------------------------
create table if not exists public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running'
    check (status in ('running', 'success', 'partial', 'failed')),
  peaks_total integer not null default 0 check (peaks_total >= 0),
  peaks_succeeded integer not null default 0 check (peaks_succeeded >= 0),
  -- Publicly readable: never store secrets or full request URLs with keys here.
  error_summary text
);

create index if not exists idx_sync_runs_started_at
  on public.sync_runs (started_at desc);

alter table public.sync_runs enable row level security;

drop policy if exists "Public can read sync runs" on public.sync_runs;
create policy "Public can read sync runs"
  on public.sync_runs
  for select
  to anon, authenticated
  using (true);

-- Explicit privileges: read for everyone, writes only for service_role.
revoke all on public.sync_runs from anon, authenticated;
grant select on public.sync_runs to anon, authenticated;
grant select, insert, update, delete on public.sync_runs to service_role;

create or replace view public.latest_peak_photos as
select distinct on (peak_id) peak_id, taken_at, taken_at_exact
from public.photo_reports
where is_approved = true
order by peak_id, taken_at desc, created_at desc;

grant select on public.latest_peak_photos to anon, authenticated;

commit;
