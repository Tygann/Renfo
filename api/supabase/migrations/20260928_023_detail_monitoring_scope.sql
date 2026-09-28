-- Keep listing-detail checks independent from schedule checks.
begin;
set local lock_timeout='5s';

alter table public.festival_monitoring_checks
  add column scope text not null default 'schedule'
    check (scope in ('schedule','details')),
  add column edit_submission_id uuid references public.festival_edit_submissions(id) on delete restrict;
create index festival_monitoring_checks_scoped_history
  on public.festival_monitoring_checks(actor_id,scope,festival_id,checked_at desc,id);

alter table public.festival_monitoring_state
  drop constraint festival_monitoring_state_pkey;
alter table public.festival_monitoring_state
  add column scope text not null default 'schedule'
    check (scope in ('schedule','details'));
alter table public.festival_monitoring_state
  add primary key(actor_id,festival_id,scope);
create index festival_monitoring_scoped_due
  on public.festival_monitoring_state(actor_id,scope,next_check_at,festival_id);

create or replace function public.record_festival_monitoring_check(p_actor uuid,p_key uuid,p_check jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare existing public.festival_monitoring_checks; inserted public.festival_monitoring_checks;
  target bigint := (p_check->>'festivalId')::bigint;
  next_check timestamptz := (p_check->>'nextCheckAt')::timestamptz;
  check_scope text := coalesce(p_check->>'scope','schedule');
  schedule_submission uuid := (p_check->>'submissionId')::uuid;
  detail_submission uuid := (p_check->>'editSubmissionId')::uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text||p_key::text,0));
  select * into existing from public.festival_monitoring_checks where actor_id=p_actor and idempotency_key=p_key;
  if found then
    if existing.festival_id<>target or existing.scope<>check_scope or existing.outcome is distinct from p_check->>'outcome'
      or existing.announcement_fingerprint is distinct from p_check->>'announcementFingerprint'
      or existing.source_urls is distinct from p_check->'sourceUrls'
      or existing.submission_id is distinct from schedule_submission
      or existing.edit_submission_id is distinct from detail_submission
      or existing.notes is distinct from p_check->>'notes' or existing.next_check_at<>next_check
    then raise exception 'idempotency_conflict'; end if;
    return to_jsonb(existing);
  end if;
  if check_scope not in ('schedule','details') then raise exception 'invalid_monitoring_scope'; end if;
  if not exists(select 1 from public.festivals where id=target and is_published is not false) then raise exception 'festival_not_found'; end if;
  if next_check is null or next_check<now()+interval '1 hour' or next_check>now()+interval '180 days' then raise exception 'invalid_next_check'; end if;
  if check_scope='schedule' then
    if detail_submission is not null or (p_check->>'outcome'='submitted' and schedule_submission is null) then raise exception 'invalid_submission_reference'; end if;
    if schedule_submission is not null and not exists(select 1 from public.festival_schedule_submissions
      where id=schedule_submission and submitted_by=p_actor and festival_id=target) then raise exception 'invalid_submission_reference'; end if;
  else
    if schedule_submission is not null or (p_check->>'outcome'='submitted' and detail_submission is null) then raise exception 'invalid_submission_reference'; end if;
    if detail_submission is not null and not exists(select 1 from public.festival_edit_submissions
      where id=detail_submission and submitted_by=p_actor and festival_id=target) then raise exception 'invalid_submission_reference'; end if;
  end if;
  insert into public.festival_monitoring_checks(actor_id,festival_id,idempotency_key,scope,outcome,announcement_fingerprint,source_urls,submission_id,edit_submission_id,notes,next_check_at)
  values(p_actor,target,p_key,check_scope,p_check->>'outcome',p_check->>'announcementFingerprint',p_check->'sourceUrls',schedule_submission,detail_submission,p_check->>'notes',next_check)
  returning * into inserted;
  insert into public.festival_monitoring_state(actor_id,festival_id,scope,last_check_id,last_checked_at,next_check_at,last_outcome)
  values(p_actor,target,check_scope,inserted.id,inserted.checked_at,next_check,inserted.outcome)
  on conflict(actor_id,festival_id,scope) do update set last_check_id=excluded.last_check_id,last_checked_at=excluded.last_checked_at,
    next_check_at=excluded.next_check_at,last_outcome=excluded.last_outcome
  where festival_monitoring_state.last_checked_at<=excluded.last_checked_at;
  return to_jsonb(inserted);
end $$;

commit;
