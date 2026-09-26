begin;
set local lock_timeout='5s';

create function public.submit_festival_schedule(p_actor uuid,p_key uuid,p_proposal jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare f public.festivals; prior public.festival_schedule_submissions; result public.festival_schedule_submissions;
begin
  if p_actor is null or p_key is null or jsonb_typeof(p_proposal)<>'object' then raise exception 'invalid_schedule_target'; end if;
  select * into f from public.festivals where id=(p_proposal->>'festivalId')::bigint for update;
  if not found or not coalesce(f.is_published,true) then raise exception 'festival_not_found'; end if;
  select * into prior from public.festival_schedule_submissions where submitted_by=p_actor and idempotency_key=p_key;
  if found then
    if prior.proposal<>p_proposal then raise exception 'idempotency_conflict'; end if;
    return to_jsonb(prior);
  end if;
  if f.schedule_version<>(p_proposal->>'expectedVersion')::bigint then raise exception 'stale_schedule_version'; end if;
  if p_proposal->>'seasonId' is not null and not exists(select 1 from public.festival_seasons
    where id=(p_proposal->>'seasonId')::uuid and festival_id=f.id) then raise exception 'season_not_found'; end if;
  if jsonb_typeof(p_proposal->'season') is distinct from 'object'
    or jsonb_typeof(p_proposal->'dates') is distinct from 'array'
    or jsonb_typeof(p_proposal->'evidence') is distinct from 'array'
    then raise exception 'invalid_schedule_fields'; end if;
  if jsonb_array_length(p_proposal->'dates')>400 or jsonb_array_length(p_proposal->'evidence') not between 1 and 20
    then raise exception 'invalid_schedule_fields'; end if;
  if not exists(select 1 from pg_timezone_names where name=p_proposal->'season'->>'timezone') then raise exception 'invalid_timezone'; end if;
  select * into prior from public.festival_schedule_submissions where submitted_by=p_actor
    and festival_id=f.id and status='pending' and proposal=p_proposal limit 1;
  if found then return to_jsonb(prior); end if;
  insert into public.festival_schedule_submissions(festival_id,season_id,submitted_by,idempotency_key,expected_version,proposal)
    values(f.id,(p_proposal->>'seasonId')::uuid,p_actor,p_key,(p_proposal->>'expectedVersion')::bigint,p_proposal)
    returning * into result;
  return to_jsonb(result);
end $$;

create function public.review_festival_schedule(p_submission uuid,p_actor uuid,p_action text,p_notes text default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare sub public.festival_schedule_submissions; f public.festivals; s jsonb; d jsonb;
  target uuid; previous jsonb; current_values jsonb; date_id bigint;
begin
  if not exists(select 1 from public.profiles where id=p_actor and lower(btrim(role)) in ('editor','admin'))
    then raise exception 'reviewer_role_required'; end if;
  if p_action not in ('approve','reject') or p_action is null or length(p_notes)>2000 then raise exception 'invalid_review'; end if;
  select * into sub from public.festival_schedule_submissions where id=p_submission;
  if not found then raise exception 'submission_not_found'; end if;
  -- All schedule writers lock festival first, then submission.
  select * into f from public.festivals where id=sub.festival_id for update;
  select * into sub from public.festival_schedule_submissions where id=p_submission for update;
  if sub.status=(case p_action when 'approve' then 'approved' else 'rejected' end) then return to_jsonb(sub); end if;
  if sub.status<>'pending' then raise exception 'submission_not_pending'; end if;
  if p_action='reject' then
    update public.festival_schedule_submissions set status='rejected',reviewed_by=p_actor,reviewed_at=now(),review_notes=p_notes
      where id=p_submission returning * into sub;
    return to_jsonb(sub);
  end if;
  if f.schedule_version<>sub.expected_version then raise exception 'stale_schedule_version'; end if;
  s:=sub.proposal->'season'; target:=sub.season_id;
  if not exists(select 1 from pg_timezone_names where name=s->>'timezone') then raise exception 'invalid_timezone'; end if;
  if target is not null then
    select jsonb_build_object('season',to_jsonb(season),'dates',coalesce((select jsonb_agg(to_jsonb(dt) order by dt.id)
      from public.festival_dates dt where dt.season_id=target and dt.record_kind='opening'),'[]'::jsonb)) into previous
      from public.festival_seasons season where id=target and festival_id=f.id;
    if not found then raise exception 'season_not_found'; end if;
    if exists(select 1 from public.festival_dates dt where dt.season_id=target and dt.record_kind='opening'
      and not exists(select 1 from jsonb_array_elements(sub.proposal->'dates') item where (item->>'id')::bigint=dt.id))
      then raise exception 'existing_dates_must_be_retained'; end if;
  end if;
  if exists(select 1 from public.festival_seasons where festival_id=f.id and id is distinct from target
    and start_date is not distinct from (s->>'startDate')::date and end_date is not distinct from (s->>'endDate')::date)
    then raise exception 'duplicate_season'; end if;
  if target is null then
    insert into public.festival_seasons(festival_id,label,year,start_date,end_date,date_status,event_status,schedule_completeness,timezone,ticket_url)
    values(f.id,s->>'label',(s->>'year')::integer,(s->>'startDate')::date,(s->>'endDate')::date,s->>'dateStatus',s->>'eventStatus',s->>'scheduleCompleteness',s->>'timezone',s->>'ticketUrl') returning id into target;
  else
    update public.festival_seasons set label=s->>'label',year=(s->>'year')::integer,start_date=(s->>'startDate')::date,end_date=(s->>'endDate')::date,
      date_status=s->>'dateStatus',event_status=s->>'eventStatus',schedule_completeness=s->>'scheduleCompleteness',timezone=s->>'timezone',
      ticket_url=s->>'ticketUrl',origin='reviewed',needs_review=false,updated_at=now() where id=target;
  end if;
  for d in select value from jsonb_array_elements(sub.proposal->'dates') loop
    if d->>'eventType'='general_admission' and
      ((d->>'startDate')::date<(s->>'startDate')::date or (d->>'endDate')::date>(s->>'endDate')::date)
      then raise exception 'date_outside_season'; end if;
    date_id:=(d->>'id')::bigint;
    if date_id is not null and not exists(select 1 from public.festival_dates where id=date_id and season_id=target and record_kind='opening')
      then raise exception 'invalid_date_id'; end if;
    if date_id is null then
      insert into public.festival_dates(festival_id,season_id,start_date,end_date,opening_time,closing_time,last_entry_time,event_type,
        theme,theme_description,event_status,admission_type,minimum_age,ticket_url)
      values(f.id,target,(d->>'startDate')::date,(d->>'endDate')::date,(d->>'openingTime')::time,(d->>'closingTime')::time,(d->>'lastEntryTime')::time,
        d->>'eventType',d->>'theme',d->>'themeDescription',d->>'status',d->>'admissionType',(d->>'minimumAge')::integer,d->>'ticketUrl');
    else
      update public.festival_dates set start_date=(d->>'startDate')::date,end_date=(d->>'endDate')::date,opening_time=(d->>'openingTime')::time,
        closing_time=(d->>'closingTime')::time,last_entry_time=(d->>'lastEntryTime')::time,event_type=d->>'eventType',theme=d->>'theme',
        theme_description=d->>'themeDescription',event_status=d->>'status',admission_type=d->>'admissionType',minimum_age=(d->>'minimumAge')::integer,
        ticket_url=d->>'ticketUrl',updated_at=now() where id=date_id;
    end if;
  end loop;
  if (s->>'scheduleCompleteness'='unknown' and jsonb_array_length(sub.proposal->'dates')>0)
    or (s->>'scheduleCompleteness'='complete' and (s->>'dateStatus'<>'confirmed' or not exists
      (select 1 from public.festival_dates where season_id=target and record_kind='opening' and event_type='general_admission' and event_status='scheduled')))
    then raise exception 'invalid_schedule_completeness'; end if;
  if s->>'scheduleCompleteness'='complete' and exists (
    select 1 from public.festival_dates where season_id=target and record_kind='opening' and event_type='general_admission' and event_status='scheduled'
    having min(start_date) is distinct from (s->>'startDate')::date or max(end_date) is distinct from (s->>'endDate')::date)
    then raise exception 'invalid_complete_schedule_bounds'; end if;
  select jsonb_build_object('season',to_jsonb(season),'dates',coalesce((select jsonb_agg(to_jsonb(dt) order by dt.id)
    from public.festival_dates dt where dt.season_id=target and dt.record_kind='opening'),'[]'::jsonb)) into current_values
    from public.festival_seasons season where id=target;
  insert into public.festival_schedule_revisions(festival_id,season_id,submission_id,changed_by,previous_values,applied_values)
    values(f.id,target,sub.id,p_actor,previous,current_values);
  update public.festivals set schedule_version=schedule_version+1,modified=now() where id=f.id;
  update public.festival_schedule_submissions set status='approved',season_id=target,reviewed_by=p_actor,reviewed_at=now(),review_notes=p_notes
    where id=p_submission returning * into sub;
  return to_jsonb(sub);
end $$;

revoke all on function public.submit_festival_schedule(uuid,uuid,jsonb),public.review_festival_schedule(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.submit_festival_schedule(uuid,uuid,jsonb),public.review_festival_schedule(uuid,uuid,text,text) to service_role;
commit;
