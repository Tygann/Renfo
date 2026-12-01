create table public.festival_monitor_schedule_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  last_tick_at timestamptz,
  last_run_id uuid references public.festival_monitor_runs(id),
  last_outcome text check (last_outcome in ('batch', 'no_ready_checks'))
);

alter table public.festival_monitor_schedule_settings enable row level security;
revoke all on public.festival_monitor_schedule_settings from public, anon, authenticated;
insert into public.festival_monitor_schedule_settings default values;

create function public.read_festival_monitor_schedule()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'enabled', settings.enabled,
    'updatedAt', settings.updated_at,
    'nextRunAt', case when settings.enabled then date_trunc('hour', now()) + interval '1 hour' end,
    'lastTickAt', settings.last_tick_at,
    'lastOutcome', settings.last_outcome,
    'lastRun', case when run.id is not null then jsonb_build_object(
      'id', run.id, 'finishedAt', run.finished_at,
      'complete', (select count(*) from public.festival_monitor_jobs where run_id = run.id and status = 'complete'),
      'blocked', (select count(*) from public.festival_monitor_jobs where run_id = run.id and status = 'blocked'),
      'total', (select count(*) from public.festival_monitor_jobs where run_id = run.id)
    ) end
  )
  from public.festival_monitor_schedule_settings settings
  left join public.festival_monitor_runs run on run.id = settings.last_run_id
  where settings.singleton;
$$;

create function public.set_festival_monitor_schedule(p_enabled boolean, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  update public.festival_monitor_schedule_settings
    set enabled = p_enabled, updated_at = now(), updated_by = p_actor
    where singleton and enabled is distinct from p_enabled;
  return public.read_festival_monitor_schedule();
end;
$$;

create function public.claim_scheduled_festival_monitor_job(p_sources jsonb, p_tick timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  settings public.festival_monitor_schedule_settings;
  job jsonb;
begin
  select * into settings from public.festival_monitor_schedule_settings where singleton for update;
  if not found or not settings.enabled or p_tick is null or
      (settings.last_tick_at is not null and p_tick <= settings.last_tick_at) then return null; end if;
  job := public.claim_manual_festival_monitor_job(p_sources, null);
  update public.festival_monitor_schedule_settings
  set last_tick_at = p_tick, last_run_id = (job ->> 'run_id')::uuid,
      last_outcome = case when job is null then 'no_ready_checks' else 'batch' end
  where singleton;
  return job;
end;
$$;

revoke all on function public.read_festival_monitor_schedule() from public, anon, authenticated;
revoke all on function public.set_festival_monitor_schedule(boolean, uuid) from public, anon, authenticated;
revoke all on function public.claim_scheduled_festival_monitor_job(jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.read_festival_monitor_schedule() to service_role;
grant execute on function public.set_festival_monitor_schedule(boolean, uuid) to service_role;
grant execute on function public.claim_scheduled_festival_monitor_job(jsonb, timestamptz) to service_role;
