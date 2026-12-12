begin;

alter table public.peaks
  add column if not exists hero_image_url text,
  add column if not exists hero_image_credit text,
  add column if not exists hero_image_caption text,
  add column if not exists fun_facts jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.peaks'::regclass
      and conname = 'peaks_fun_facts_shape_check'
  ) then
    alter table public.peaks
      add constraint peaks_fun_facts_shape_check
      check (
        jsonb_typeof(fun_facts) = 'array'
        and jsonb_array_length(fun_facts) <= 5
        and not jsonb_path_exists(fun_facts, '$[*] ? (@.type() != "object" || !exists(@.title) || @.title.type() != "string" || !exists(@.text) || @.text.type() != "string")')
      );
  end if;
end $$;

alter table public.weather_snapshots
  add column if not exists temp_peak_day_c numeric(4, 1),
  add column if not exists temp_valley_day_c numeric(4, 1),
  add column if not exists wind_peak_day_kmh numeric(5, 1),
  add column if not exists gust_peak_day_kmh numeric(5, 1),
  add column if not exists wind_valley_day_kmh numeric(5, 1),
  add column if not exists gust_valley_day_kmh numeric(5, 1);

create or replace view public.latest_peak_photos as
select distinct on (peak_id) peak_id, taken_at, taken_at_exact
from public.photo_reports
where is_approved = true
order by peak_id, taken_at desc, created_at desc;

grant select on public.latest_peak_photos to anon, authenticated;

commit;
