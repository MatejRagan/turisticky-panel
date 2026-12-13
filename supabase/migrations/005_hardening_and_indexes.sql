-- =============================================================================
-- 005: photo_reports validation hardening & weather_snapshots index optimization
-- Backward compatible and idempotent.
-- =============================================================================

begin;

-- photo_reports validation constraints (NOT VALID preserves any legacy rows while
-- strictly validating every new INSERT/UPDATE from anon or authenticated clients).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.photo_reports'::regclass
      and conname = 'photo_reports_note_length_check'
  ) then
    alter table public.photo_reports
      add constraint photo_reports_note_length_check
      check (note is null or char_length(note) <= 500) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.photo_reports'::regclass
      and conname = 'photo_reports_author_length_check'
  ) then
    alter table public.photo_reports
      add constraint photo_reports_author_length_check
      check (char_length(trim(author_name)) between 1 and 80) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.photo_reports'::regclass
      and conname = 'photo_reports_gear_count_check'
  ) then
    alter table public.photo_reports
      add constraint photo_reports_gear_count_check
      check (cardinality(recommended_gear) <= 10) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.photo_reports'::regclass
      and conname = 'photo_reports_image_path_format_check'
  ) then
    alter table public.photo_reports
      add constraint photo_reports_image_path_format_check
      check (image_path ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(webp|jpg)$') not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.photo_reports'::regclass
      and conname = 'photo_reports_image_url_storage_check'
  ) then
    alter table public.photo_reports
      add constraint photo_reports_image_url_storage_check
      check (
        image_url ~ '^https://[^[:space:]]+/storage/v1/object/public/terrain-photos/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(webp|jpg)$'
      ) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.photo_reports'::regclass
      and conname = 'photo_reports_taken_at_range_check'
  ) then
    alter table public.photo_reports
      add constraint photo_reports_taken_at_range_check
      check (taken_at >= date '2000-01-01' and taken_at <= (current_date + interval '1 day')::date) not valid;
  end if;
end $$;

-- weather_snapshots indexes:
-- unique (peak_id, forecast_date) already creates a composite btree index on (peak_id, forecast_date).
-- Drop the redundant duplicate and index forecast_date for fast map summary queries.
drop index if exists public.idx_weather_snapshots_peak_date;

create index if not exists idx_weather_snapshots_forecast_date
  on public.weather_snapshots (forecast_date);

commit;
