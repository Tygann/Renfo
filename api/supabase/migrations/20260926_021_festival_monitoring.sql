-- Private monitoring history; it cannot publish or approve festival changes.
begin;
create table public.festival_monitoring_checks (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete cascade,
  festival_id bigint not null references public.festivals(id) on delete restrict,
  idempotency_key uuid not null,
  outcome text not null check (outcome in ('unchanged','submitted','needs_review','unavailable','error')),
  announcement_fingerprint text check (length(announcement_fingerprint) between 1 and 200),
  source_urls jsonb not null default '[]' check (jsonb_typeof(source_urls)='array' and jsonb_array_length(source_urls)<=20),
  submission_id uuid references public.festival_schedule_submissions(id) on delete restrict,
  notes text check (length(notes)<=2000),
  checked_at timestamptz not null default now(),
  next_check_at timestamptz not null,
  unique(actor_id,idempotency_key)
);
create index festival_monitoring_checks_history on public.festival_monitoring_checks(actor_id,festival_id,checked_at desc,id);
create table public.festival_monitoring_state (
  actor_id uuid not null references auth.users(id) on delete cascade,
  festival_id bigint not null references public.festivals(id) on delete restrict,
  last_check_id uuid not null references public.festival_monitoring_checks(id) on delete restrict,
  last_checked_at timestamptz not null,
  next_check_at timestamptz not null,
  last_outcome text not null,
  primary key(actor_id,festival_id)
);
create index festival_monitoring_due on public.festival_monitoring_state(actor_id,next_check_at,festival_id);
alter table public.festival_monitoring_checks enable row level security;
alter table public.festival_monitoring_state enable row level security;
create policy monitoring_checks_read on public.festival_monitoring_checks for select to authenticated
  using(actor_id=auth.uid() or public.has_role('editor') or public.has_role('admin'));
create policy monitoring_state_read on public.festival_monitoring_state for select to authenticated
  using(actor_id=auth.uid() or public.has_role('editor') or public.has_role('admin'));
revoke all on public.festival_monitoring_checks,public.festival_monitoring_state from public,anon,authenticated;
grant select on public.festival_monitoring_checks,public.festival_monitoring_state to authenticated;
grant all on public.festival_monitoring_checks,public.festival_monitoring_state to service_role;

create function public.record_festival_monitoring_check(p_actor uuid,p_key uuid,p_check jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare existing public.festival_monitoring_checks; inserted public.festival_monitoring_checks;
  target bigint := (p_check->>'festivalId')::bigint;
  next_check timestamptz := (p_check->>'nextCheckAt')::timestamptz;
begin
  -- Serialize retries by actor/key before checking for an existing result.
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text||p_key::text,0));
  select * into existing from public.festival_monitoring_checks where actor_id=p_actor and idempotency_key=p_key;
  if found then
    if existing.festival_id<>target or existing.outcome is distinct from p_check->>'outcome'
      or existing.announcement_fingerprint is distinct from p_check->>'announcementFingerprint'
      or existing.source_urls is distinct from p_check->'sourceUrls'
      or existing.submission_id is distinct from (p_check->>'submissionId')::uuid
      or existing.notes is distinct from p_check->>'notes' or existing.next_check_at<>next_check
    then raise exception 'idempotency_conflict'; end if;
    return to_jsonb(existing);
  end if;
  if not exists(select 1 from public.festivals where id=target and is_published is not false) then raise exception 'festival_not_found'; end if;
  if next_check is null or next_check<now()+interval '1 hour' or next_check>now()+interval '180 days' then raise exception 'invalid_next_check'; end if;
  if p_check->>'outcome'='submitted' and p_check->>'submissionId' is null then raise exception 'invalid_submission_reference'; end if;
  if p_check->>'submissionId' is not null and not exists(select 1 from public.festival_schedule_submissions
    where id=(p_check->>'submissionId')::uuid and submitted_by=p_actor and festival_id=target)
  then raise exception 'invalid_submission_reference'; end if;
  insert into public.festival_monitoring_checks(actor_id,festival_id,idempotency_key,outcome,announcement_fingerprint,source_urls,submission_id,notes,next_check_at)
  values(p_actor,target,p_key,p_check->>'outcome',p_check->>'announcementFingerprint',p_check->'sourceUrls',(p_check->>'submissionId')::uuid,p_check->>'notes',next_check)
  returning * into inserted;
  insert into public.festival_monitoring_state(actor_id,festival_id,last_check_id,last_checked_at,next_check_at,last_outcome)
  values(p_actor,target,inserted.id,inserted.checked_at,next_check,inserted.outcome)
  on conflict(actor_id,festival_id) do update set last_check_id=excluded.last_check_id,last_checked_at=excluded.last_checked_at,
    next_check_at=excluded.next_check_at,last_outcome=excluded.last_outcome
  where festival_monitoring_state.last_checked_at<=excluded.last_checked_at;
  return to_jsonb(inserted);
end $$;
revoke all on function public.record_festival_monitoring_check(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.record_festival_monitoring_check(uuid,uuid,jsonb) to service_role;
commit;
