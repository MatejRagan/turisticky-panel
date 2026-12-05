-- Add optional reference valley coordinates for weather and inversion sampling.
-- Existing rows remain valid and continue using the peak coordinate fallback.
begin;

alter table public.peaks
  add column if not exists valley_lat double precision
    check (valley_lat between -90 and 90),
  add column if not exists valley_lon double precision
    check (valley_lon between -180 and 180);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'peaks_valley_coordinates_pair_check'
      and conrelid = 'public.peaks'::regclass
  ) then
    alter table public.peaks
      add constraint peaks_valley_coordinates_pair_check
      check ((valley_lat is null) = (valley_lon is null));
  end if;
end $$;

commit;
