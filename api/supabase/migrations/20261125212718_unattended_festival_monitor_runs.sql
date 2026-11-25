create table public.festival_monitor_runs (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('due', 'full')),
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create unique index festival_monitor_one_active_run
  on public.festival_monitor_runs ((true)) where finished_at is null;

create table public.festival_monitor_jobs (
  run_id uuid not null references public.festival_monitor_runs(id),
  festival_id integer not null,
  scope text not null check (scope in ('schedule', 'details', 'assets')),
  status text not null default 'queued' check (status in ('queued', 'running', 'complete', 'blocked')),
  available_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0),
  lease_token uuid,
  lease_expires_at timestamptz,
  result jsonb,
  primary key (run_id, festival_id, scope),
  check ((status = 'running') = (lease_token is not null)),
  check ((status = 'running') = (lease_expires_at is not null)),
  check (jsonb_typeof(result) = 'object')
);

create index festival_monitor_claim_jobs
  on public.festival_monitor_jobs (run_id, available_at, festival_id, scope)
  where status in ('queued', 'running');

alter table public.festival_monitor_runs enable row level security;
alter table public.festival_monitor_jobs enable row level security;
revoke all on public.festival_monitor_runs, public.festival_monitor_jobs from public, anon, authenticated;
grant select on public.festival_monitor_runs, public.festival_monitor_jobs to service_role;

create function public.start_festival_monitor_run(p_mode text, p_jobs jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_run uuid;
begin
  if p_jobs is null or jsonb_typeof(p_jobs) <> 'array' or jsonb_array_length(p_jobs) = 0 then
    raise exception 'monitor_jobs_required';
  end if;
  insert into public.festival_monitor_runs (mode) values (p_mode) returning id into v_run;
  insert into public.festival_monitor_jobs (run_id, festival_id, scope)
  select distinct v_run, job.festival_id, job.scope
  from jsonb_to_recordset(p_jobs) as job(festival_id integer, scope text)
  join public.festivals as festival on festival.id = job.festival_id and festival.is_published is not false;
  if not found then raise exception 'monitor_jobs_required'; end if;
  return v_run;
end;
$$;

create function public.claim_festival_monitor_job(p_run uuid)
returns setof public.festival_monitor_jobs language sql security definer set search_path = '' as $$
  with candidate as (
    select job.run_id, job.festival_id, job.scope
    from public.festival_monitor_jobs as job
    join public.festival_monitor_runs as run on run.id = job.run_id
    where job.run_id = p_run and run.finished_at is null and job.available_at <= now()
      and (job.status = 'queued' or (job.status = 'running' and job.lease_expires_at <= now()))
    order by job.available_at, job.festival_id, job.scope
    limit 1 for update of job skip locked
  )
  update public.festival_monitor_jobs as job
  set status = 'running', attempts = job.attempts + 1, lease_token = gen_random_uuid(),
      lease_expires_at = now() + interval '10 minutes'
  from candidate
  where (job.run_id, job.festival_id, job.scope) = (candidate.run_id, candidate.festival_id, candidate.scope)
  returning job.*;
$$;

create function public.finish_festival_monitor_job(
  p_run uuid, p_festival integer, p_scope text, p_lease uuid, p_status text, p_result jsonb
)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_status is null or p_status not in ('queued', 'complete', 'blocked') then
    raise exception 'invalid_monitor_job_status';
  end if;
  perform 1 from public.festival_monitor_runs where id = p_run and finished_at is null for update;
  if not found then return false; end if;
  update public.festival_monitor_jobs
  set status = p_status, result = p_result, lease_token = null, lease_expires_at = null,
      available_at = case when p_status = 'queued' then now() + interval '5 minutes' else now() end
  where run_id = p_run and festival_id = p_festival and scope = p_scope
    and status = 'running' and lease_token = p_lease and lease_expires_at > now();
  if not found then return false; end if;
  update public.festival_monitor_runs set finished_at = now() where id = p_run
    and not exists (select 1 from public.festival_monitor_jobs where run_id = p_run and status in ('queued', 'running'));
  return true;
end;
$$;

revoke all on function public.start_festival_monitor_run(text, jsonb) from public, anon, authenticated;
revoke all on function public.claim_festival_monitor_job(uuid) from public, anon, authenticated;
revoke all on function public.finish_festival_monitor_job(uuid, integer, text, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.start_festival_monitor_run(text, jsonb) to service_role;
grant execute on function public.claim_festival_monitor_job(uuid) to service_role;
grant execute on function public.finish_festival_monitor_job(uuid, integer, text, uuid, text, jsonb) to service_role;

create function public.read_festival_monitor_progress()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', run.id, 'mode', run.mode, 'startedAt', run.started_at, 'finishedAt', run.finished_at,
    'total', count(*),
    'queued', count(*) filter (where job.status = 'queued' or (job.status = 'running' and job.lease_expires_at <= now())),
    'running', count(*) filter (where job.status = 'running' and job.lease_expires_at > now()),
    'complete', count(*) filter (where job.status = 'complete'),
    'blocked', count(*) filter (where job.status = 'blocked'),
    'changedSources', coalesce(sum(jsonb_array_length(jsonb_path_query_array(job.result, '$.findings[*] ? (@.outcome == "source_changed")'))), 0)
  )
  from (
    select * from public.festival_monitor_runs
    order by started_at desc, id desc limit 1
  ) as run
  join public.festival_monitor_jobs as job on job.run_id = run.id
  group by run.id, run.mode, run.started_at, run.finished_at;
$$;

revoke all on function public.read_festival_monitor_progress() from public, anon, authenticated;
grant execute on function public.read_festival_monitor_progress() to service_role;

create index festival_monitor_latest_source_results
  on public.festival_monitor_jobs (festival_id, scope, available_at desc)
  where status in ('complete', 'blocked');

create function public.read_festival_monitor_source_state()
returns table(festival_id integer, scope text, checked_at timestamptz, source_urls jsonb, snapshots jsonb)
language sql stable security definer set search_path = '' as $$
  select distinct on (job.festival_id, job.scope)
    job.festival_id, job.scope, job.available_at, job.result -> 'sourceUrls', job.result -> 'snapshots'
  from public.festival_monitor_jobs as job
  where job.status in ('complete', 'blocked')
  order by job.festival_id, job.scope, job.available_at desc, job.run_id desc;
$$;

revoke all on function public.read_festival_monitor_source_state() from public, anon, authenticated;
grant execute on function public.read_festival_monitor_source_state() to service_role;
