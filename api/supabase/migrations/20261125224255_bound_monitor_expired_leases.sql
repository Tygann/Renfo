create or replace function public.claim_due_festival_monitor_job(p_sources jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_run uuid;
  v_due jsonb;
  v_job public.festival_monitor_jobs;
  v_snapshots jsonb;
begin
  -- Serialize run selection and creation across concurrent cron invocations.
  perform pg_catalog.pg_advisory_xact_lock(503447219);
  select id into v_run from public.festival_monitor_runs where finished_at is null;
  if v_run is null then
    select jsonb_agg(jsonb_build_object('festival_id', source.festival_id, 'scope', source.scope))
      into v_due
    from jsonb_to_recordset(p_sources) as source(festival_id integer, scope text, urls jsonb, interval_hours integer)
    join public.festivals f on f.id = source.festival_id and f.is_published is not false
    left join lateral (
      select job.available_at, job.result -> 'sourceUrls' as urls
      from public.festival_monitor_jobs job
      where job.festival_id = source.festival_id and job.scope = source.scope and job.status in ('complete', 'blocked')
      order by job.available_at desc, job.run_id desc limit 1
    ) previous on true
    where previous.urls is null or not (previous.urls @> source.urls and source.urls @> previous.urls)
      or previous.available_at <= now() - make_interval(hours => source.interval_hours);
    if v_due is null then return null; end if;
    v_run := public.start_festival_monitor_run('due', v_due);
  end if;

  -- An invocation terminated by the runtime cannot release its own lease.
  update public.festival_monitor_jobs job
  set status = 'blocked', lease_token = null, lease_expires_at = null, available_at = now(),
    result = coalesce(job.result, '{}'::jsonb) || jsonb_build_object(
      'findings', jsonb_build_array(jsonb_build_object('outcome', 'source_invocation_attempts_exhausted')),
      'snapshots', coalesce(job.result -> 'snapshots',
        (select prior.result -> 'snapshots' from public.festival_monitor_jobs prior
         where prior.festival_id = job.festival_id and prior.scope = job.scope and prior.status in ('complete', 'blocked')
         order by prior.available_at desc, prior.run_id desc limit 1), '[]'::jsonb),
      'sourceUrls', coalesce(
        (select source.urls from jsonb_to_recordset(p_sources) as source(festival_id integer, scope text, urls jsonb)
         where source.festival_id = job.festival_id and source.scope = job.scope limit 1),
        job.result -> 'sourceUrls', '[]'::jsonb))
  where job.run_id = v_run and job.status = 'running' and job.lease_expires_at <= now() and job.attempts >= 3;

  update public.festival_monitor_runs run set finished_at = now()
  where run.id = v_run and run.finished_at is null and not exists (
    select 1 from public.festival_monitor_jobs job
    where job.run_id = v_run and job.status in ('queued', 'running'));
  select * into v_job from public.claim_festival_monitor_job(v_run);
  if not found then return null; end if;
  select job.result -> 'snapshots' into v_snapshots
  from public.festival_monitor_jobs job
  where job.festival_id = v_job.festival_id and job.scope = v_job.scope and job.status in ('complete', 'blocked')
  order by job.available_at desc, job.run_id desc limit 1;
  return jsonb_build_object('run_id', v_run, 'festival_id', v_job.festival_id, 'scope', v_job.scope,
    'lease_token', v_job.lease_token, 'attempts', v_job.attempts, 'snapshots', coalesce(v_snapshots, '[]'::jsonb));
end;
$$;

revoke all on function public.claim_due_festival_monitor_job(jsonb) from public, anon, authenticated;
grant execute on function public.claim_due_festival_monitor_job(jsonb) to service_role;
