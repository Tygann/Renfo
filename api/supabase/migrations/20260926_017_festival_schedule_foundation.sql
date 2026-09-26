-- Additive expansion. The legacy feed and review RPCs remain operational.
-- Existing festival_dates rows describe season ranges, NOT continuous openings.
begin;
set local lock_timeout = '5s';
lock table public.festivals, public.festival_dates in share row exclusive mode;

-- Transactional recovery snapshot, outside the exposed public schema.
create schema if not exists renfo_recovery;
revoke all on schema renfo_recovery from public, anon, authenticated;
create table renfo_recovery.schedule_017_festivals as table public.festivals;
create table renfo_recovery.schedule_017_dates as table public.festival_dates;
revoke all on all tables in schema renfo_recovery from public, anon, authenticated;

-- Live grants/policy previously allowed anonymous UPDATE. Only the backend
-- service role and SECURITY DEFINER approval functions may publish changes.
drop policy if exists "public can update festivals" on public.festivals;
revoke insert,update,delete,truncate,references,trigger on public.festivals from public,anon,authenticated;

alter table public.festivals add column schedule_version bigint not null default 0;

create table public.festival_seasons (
  id uuid primary key default gen_random_uuid(),
  festival_id bigint not null references public.festivals(id) on delete restrict,
  label text not null check (length(btrim(label)) between 1 and 200),
  year integer check (year between 1500 and 2500),
  start_date date,
  end_date date,
  date_status text not null check (date_status in ('tbd','partial','confirmed')),
  event_status text not null default 'scheduled' check (event_status in ('scheduled','postponed','cancelled')),
  schedule_completeness text not null default 'unknown' check (schedule_completeness in ('unknown','partial','complete')),
  timezone text,
  ticket_url text check (ticket_url is null or ticket_url ~ '^https?://'),
  legacy_opening_time time,
  legacy_closing_time time,
  origin text not null default 'reviewed' check (origin in ('legacy','reviewed')),
  needs_review boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (festival_id, id),
  check (start_date is null or end_date is null or start_date <= end_date),
  check ((date_status='tbd' and start_date is null and end_date is null)
    or (date_status='partial' and (start_date is null) <> (end_date is null))
    or (date_status='confirmed' and start_date is not null and end_date is not null))
);
create unique index festival_seasons_exact_range on public.festival_seasons
  (festival_id, start_date, end_date) nulls not distinct;
create index festival_seasons_festival_dates on public.festival_seasons(festival_id, start_date, end_date);

-- Exact duplicates from the two legacy sources become one season. No years or
-- opening weekends are extrapolated. Unreasonable ranges are preserved/flagged.
insert into public.festival_seasons
  (festival_id,label,year,start_date,end_date,date_status,origin,needs_review)
select festival_id, coalesce(extract(year from coalesce(start_date,end_date))::text,'Dates TBD'),
  extract(year from coalesce(start_date,end_date))::integer, start_date,end_date,
  case when start_date is null and end_date is null then 'tbd'
       when start_date is null or end_date is null then 'partial' else 'confirmed' end,
  'legacy', true
from (
  select id festival_id,"dateBegin" start_date,"dateEnd" end_date from public.festivals
  union
  select festival_id,start_date,end_date from public.festival_dates
) ranges;

alter table public.festivals add column legacy_season_id uuid;
alter table public.festivals add constraint festivals_legacy_season_fk
  foreign key (id,legacy_season_id) references public.festival_seasons(festival_id,id);
update public.festivals f set legacy_season_id=s.id
from public.festival_seasons s where s.festival_id=f.id
  and s.start_date is not distinct from f."dateBegin"
  and s.end_date is not distinct from f."dateEnd";
update public.festival_seasons s set legacy_opening_time=f."timeBegin",legacy_closing_time=f."timeEnd"
from public.festivals f where f.legacy_season_id=s.id;

alter table public.festival_dates
  add column season_id uuid,
  add column record_kind text not null default 'legacy_season_range',
  add column opening_time time,
  add column closing_time time,
  add column last_entry_time time,
  add column event_type text not null default 'general_admission',
  add column theme text,
  add column theme_description text,
  add column event_status text not null default 'scheduled',
  add column admission_type text not null default 'unknown',
  add column minimum_age integer,
  add column ticket_url text,
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();
update public.festival_dates d set season_id=s.id from public.festival_seasons s
where s.festival_id=d.festival_id and s.start_date=d.start_date and s.end_date=d.end_date;
alter table public.festival_dates alter column season_id set not null;
alter table public.festival_dates alter column record_kind set default 'opening';
alter table public.festival_dates
  add constraint festival_dates_season_fk foreign key(festival_id,season_id)
    references public.festival_seasons(festival_id,id) on delete restrict,
  add constraint festival_dates_kind_check check (record_kind in ('legacy_season_range','opening')),
  add constraint festival_dates_range_check check (end_date >= start_date),
  add constraint festival_dates_event_check check (event_type in ('general_admission','after_hours','school_day','camping','special_event')),
  add constraint festival_dates_status_check check (event_status in ('scheduled','postponed','cancelled')),
  add constraint festival_dates_admission_check check (admission_type in ('free','included','separate_ticket','unknown')),
  add constraint festival_dates_age_check check (minimum_age between 0 and 120),
  add constraint festival_dates_theme_check check (length(theme)<=200 and length(theme_description)<=2000),
  add constraint festival_dates_ticket_check check (ticket_url is null or ticket_url ~ '^https?://'),
  add constraint festival_dates_hours_check check (end_date>start_date or opening_time is null or closing_time is null or closing_time>opening_time),
  add constraint festival_dates_entry_check check (last_entry_time is null or
    (start_date=end_date and opening_time is not null and closing_time is not null
     and last_entry_time between opening_time and closing_time));
create index festival_dates_season on public.festival_dates(season_id,start_date,id);
create unique index festival_dates_unique_opening on public.festival_dates
  (season_id,start_date,end_date,opening_time,closing_time,event_type) nulls not distinct
  where record_kind='opening';

create table public.festival_schedule_submissions (
  id uuid primary key default gen_random_uuid(),
  festival_id bigint not null references public.festivals(id) on delete restrict,
  season_id uuid references public.festival_seasons(id) on delete restrict,
  submitted_by uuid not null references auth.users(id),
  idempotency_key uuid not null,
  expected_version bigint not null check (expected_version>=0),
  proposal jsonb not null check (jsonb_typeof(proposal)='object'),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references auth.users(id),
  review_notes text check (length(review_notes)<=2000),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique(submitted_by,idempotency_key)
);
create index festival_schedule_submissions_queue on public.festival_schedule_submissions(status,created_at,id);
create index festival_schedule_submissions_owner on public.festival_schedule_submissions(submitted_by,created_at,id);
create table public.festival_schedule_revisions (
  id bigint generated always as identity primary key,
  festival_id bigint not null references public.festivals(id),
  season_id uuid not null references public.festival_seasons(id),
  submission_id uuid unique references public.festival_schedule_submissions(id),
  changed_by uuid references auth.users(id),
  previous_values jsonb,
  applied_values jsonb not null,
  created_at timestamptz not null default now()
);
create index festival_schedule_revisions_season on public.festival_schedule_revisions(season_id,created_at);

-- Owner/reviewer visibility only for proposals and their evidence. Canonical
-- schedules are readable only for published festivals; no client table writes.
alter table public.festival_seasons enable row level security;
alter table public.festival_schedule_submissions enable row level security;
alter table public.festival_schedule_revisions enable row level security;
revoke all on public.festival_seasons,public.festival_schedule_submissions,public.festival_schedule_revisions from public,anon,authenticated;
grant select on public.festival_seasons,public.festival_dates to anon,authenticated;
grant select on public.festival_schedule_submissions,public.festival_schedule_revisions to authenticated;
grant all on public.festival_seasons,public.festival_dates,public.festival_schedule_submissions,public.festival_schedule_revisions to service_role;
grant usage,select on sequence public.festival_schedule_revisions_id_seq to service_role;
revoke insert,update,delete,truncate,references,trigger on public.festival_dates from public,anon,authenticated;
create policy seasons_public_read on public.festival_seasons for select to anon,authenticated
  using (exists(select 1 from public.festivals f where f.id=festival_id and coalesce(f.is_published,true)));
create policy opening_dates_public_read on public.festival_dates for select to anon,authenticated
  using (record_kind='opening' and exists(select 1 from public.festivals f where f.id=festival_id and coalesce(f.is_published,true)));
create policy schedule_submission_read on public.festival_schedule_submissions for select to authenticated
  using (submitted_by=auth.uid() or public.has_role('editor') or public.has_role('admin'));
create policy schedule_revision_review on public.festival_schedule_revisions for select to authenticated
  using (public.has_role('editor') or public.has_role('admin'));

-- Transitional capture keeps old clients' approved edits represented. A legacy
-- change records a new range rather than destroying previously stored dates.
create function public.capture_legacy_festival_schedule() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare target uuid;
begin
  if tg_op='UPDATE' and new."dateBegin" is not distinct from old."dateBegin"
    and new."dateEnd" is not distinct from old."dateEnd"
    and new."timeBegin" is not distinct from old."timeBegin"
    and new."timeEnd" is not distinct from old."timeEnd" then return new; end if;
  insert into public.festival_seasons(festival_id,label,year,start_date,end_date,date_status,origin,needs_review,legacy_opening_time,legacy_closing_time)
  values(new.id,coalesce(extract(year from coalesce(new."dateBegin",new."dateEnd"))::text,'Dates TBD'),
    extract(year from coalesce(new."dateBegin",new."dateEnd"))::integer,new."dateBegin",new."dateEnd",
    case when new."dateBegin" is null and new."dateEnd" is null then 'tbd'
      when new."dateBegin" is null or new."dateEnd" is null then 'partial' else 'confirmed' end,
    'legacy',true,new."timeBegin",new."timeEnd")
  on conflict (festival_id,start_date,end_date) do update set
    legacy_opening_time=excluded.legacy_opening_time,legacy_closing_time=excluded.legacy_closing_time,updated_at=now()
  returning id into target;
  update public.festivals set legacy_season_id=target,schedule_version=schedule_version+1 where id=new.id;
  return new;
end $$;
revoke all on function public.capture_legacy_festival_schedule() from public,anon,authenticated;
create trigger festivals_capture_schedule after insert or update of "dateBegin","dateEnd","timeBegin","timeEnd"
  on public.festivals for each row execute function public.capture_legacy_festival_schedule();

do $$ begin
  if exists (select id,festival_id,start_date,end_date from renfo_recovery.schedule_017_dates
             except select id,festival_id,start_date,end_date from public.festival_dates)
    or (select count(*) from public.festival_dates)<>(select count(*) from renfo_recovery.schedule_017_dates)
    then raise exception 'Historical date preservation failed'; end if;
  if exists(select 1 from public.festivals where legacy_season_id is null)
    then raise exception 'Missing current-season mapping'; end if;
end $$;
commit;
