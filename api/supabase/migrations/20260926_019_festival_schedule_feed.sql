begin;
set local lock_timeout='5s';
-- Preserve the old JSON column names and ordering. Selection is evaluated on
-- every database read: ongoing, nearest future, most recent past. Unreviewed
-- imported history never replaces the legacy current-season pointer.
create or replace view public.public_festivals_feed as
select f.id,nullif(trim(both from f.slug),'') as slug,
  f.x,f.zip,f.city,f.name,f.email,f.phone,f.state,f.address,f.status,
  s.end_date as "dateEnd",f."placeID",coalesce(s.ticket_url,f.tickets) as tickets,
  case when s.origin='legacy' then s.legacy_closing_time else hours.closing_time end as "timeEnd",
  f.website,f.youtube,f.facebook,f.latitude,f.modified,
  s.start_date as "dateBegin",f.instagram,f.longitude,
  case when s.origin='legacy' then s.legacy_opening_time else hours.opening_time end as "timeBegin",
  f.attendance,f.description,f.established,f.abbreviation,f.discontinued,f."lostAndFound",f."logoKey",f."mapKey",f."campKey",
  s.id as season_id,s.timezone as season_timezone,s.schedule_completeness,
  coalesce(openings.dates,'[]'::jsonb) as opening_dates,f.schedule_version
from public.festivals f
left join lateral (
  select candidate.* from public.festival_seasons candidate
  cross join lateral (select (current_timestamp at time zone coalesce(candidate.timezone,'UTC'))::date today) clock
  where candidate.festival_id=f.id and (candidate.origin='reviewed' or candidate.id=f.legacy_season_id)
    and candidate.event_status='scheduled'
  order by case when candidate.start_date<=clock.today and candidate.end_date>=clock.today then 0
    when candidate.start_date>clock.today then 1
    when candidate.end_date<clock.today then 2 else 3 end,
    case when candidate.start_date>clock.today then candidate.start_date end asc,
    case when candidate.start_date<=clock.today and candidate.end_date>=clock.today then candidate.start_date end asc,
    candidate.end_date desc nulls last,candidate.id
  limit 1
) s on true
left join lateral (
  select case when count(*)=count(opening_time) and count(distinct opening_time)=1 then min(opening_time) end opening_time,
    case when count(*)=count(closing_time) and count(distinct closing_time)=1 then min(closing_time) end closing_time
  from public.festival_dates where season_id=s.id and record_kind='opening' and event_type='general_admission' and event_status='scheduled'
) hours on true
left join lateral (
  select jsonb_agg(jsonb_build_object('startDate',start_date,'endDate',end_date) order by start_date,id) dates
  from public.festival_dates where season_id=s.id and record_kind='opening' and event_type='general_admission' and event_status='scheduled'
) openings on true
where coalesce(f.is_published,true)=true;

-- A flat legacy payload cannot identify which of several reviewed seasons it
-- intends to change. Fail explicitly instead of overwriting a different year.
create function public.guard_legacy_schedule_edit() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if (new."dateBegin",new."dateEnd",new."timeBegin",new."timeEnd") is distinct from
     (old."dateBegin",old."dateEnd",old."timeBegin",old."timeEnd")
    and exists(select 1 from public.festival_seasons where festival_id=old.id and origin='reviewed')
    then raise exception 'schedule_api_required'; end if;
  return new;
end $$;
revoke all on function public.guard_legacy_schedule_edit() from public,anon,authenticated;
create trigger festivals_guard_reviewed_schedule before update of "dateBegin","dateEnd","timeBegin","timeEnd"
  on public.festivals for each row execute function public.guard_legacy_schedule_edit();
commit;
