alter table public.festival_monitor_runs add column manually_started boolean not null default false;

create function public.claim_manual_festival_monitor_job(p_sources jsonb, p_run uuid, p_manual boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_run uuid;
  job jsonb;
begin
  perform pg_catalog.pg_advisory_xact_lock(503447219);
  select id into v_run from public.festival_monitor_runs where finished_at is null;
  if p_run is not null and p_run is distinct from v_run then return null; end if;

  if exists (
    select 1 from public.festival_monitor_jobs
    where run_id = v_run and status = 'running' and lease_expires_at > now()
  ) then return null; end if;
  job := public.claim_due_festival_monitor_job(p_sources);
  if v_run is null and p_manual and job is not null then
    update public.festival_monitor_runs set manually_started = true where id = (job ->> 'run_id')::uuid;
  end if;
  return job;
end;
$$;

revoke all on function public.claim_manual_festival_monitor_job(jsonb, uuid, boolean) from public, anon, authenticated;
grant execute on function public.claim_manual_festival_monitor_job(jsonb, uuid, boolean) to service_role;

create or replace function public.claim_manual_festival_monitor_job(p_sources jsonb, p_run uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select public.claim_manual_festival_monitor_job(p_sources, p_run, true);
$$;

create or replace function public.claim_scheduled_festival_monitor_job(p_sources jsonb, p_tick timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  settings public.festival_monitor_schedule_settings;
  job jsonb;
  manual_run uuid;
begin
  select * into settings from public.festival_monitor_schedule_settings where singleton for update;
  if not found or p_tick is null then return null; end if;
  perform pg_catalog.pg_advisory_xact_lock(503447219);
  select id into manual_run from public.festival_monitor_runs
  where manually_started and finished_at is null;
  if manual_run is not null then
    return public.claim_manual_festival_monitor_job(p_sources, manual_run, true);
  end if;
  if not settings.enabled or
      (settings.last_tick_at is not null and p_tick <= settings.last_tick_at) then return null; end if;
  job := public.claim_manual_festival_monitor_job(p_sources, null, false);
  update public.festival_monitor_schedule_settings
  set last_tick_at = p_tick, last_run_id = (job ->> 'run_id')::uuid,
      last_outcome = case when job is null then 'no_ready_checks' else 'batch' end
  where singleton;
  return job;
end;
$$;
