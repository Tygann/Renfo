-- Migration: authenticated festival check-ins and private attendance badges.

create table if not exists public.festival_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  festival_id integer not null references public.festivals(id) on delete cascade,
  attendance_year integer not null,
  checked_in_at timestamptz not null default now(),
  distance_miles numeric(8, 4) not null,
  validation_method text not null default 'date_location',
  created_at timestamptz not null default now(),
  constraint festival_checkins_attendance_year_chk
    check (attendance_year between 1500 and 2100),
  constraint festival_checkins_distance_miles_chk
    check (distance_miles >= 0),
  constraint festival_checkins_validation_method_chk
    check (validation_method in ('date_location'))
);

create unique index if not exists festival_checkins_user_festival_year_key
  on public.festival_checkins (user_id, festival_id, attendance_year);

create index if not exists festival_checkins_user_checked_in_at_idx
  on public.festival_checkins (user_id, checked_in_at desc);

create index if not exists festival_checkins_festival_id_idx
  on public.festival_checkins (festival_id);

alter table public.festival_checkins enable row level security;

drop policy if exists "festival_checkins_read_own_or_admin"
  on public.festival_checkins;
create policy "festival_checkins_read_own_or_admin"
on public.festival_checkins
for select
to authenticated
using (
  user_id = auth.uid()
  or public.has_role('admin')
);

comment on table public.festival_checkins is
  'Server-validated user festival attendance check-ins used to award private festival badges.';

comment on column public.festival_checkins.distance_miles is
  'Rounded distance from the provided device location to the festival coordinate at check-in time. Exact device coordinates are intentionally not stored.';

comment on column public.festival_checkins.validation_method is
  'Validation method used by the Renfo API. v1 supports date_location only.';
