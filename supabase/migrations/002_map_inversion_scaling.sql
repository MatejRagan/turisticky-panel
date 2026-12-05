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

commit;
