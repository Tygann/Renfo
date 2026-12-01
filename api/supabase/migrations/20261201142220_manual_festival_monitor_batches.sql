create function public.claim_manual_festival_monitor_job(p_sources jsonb, p_run uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_run uuid;
  v_due jsonb;
begin
  perform pg_catalog.pg_advisory_xact_lock(503447219);
  select id into v_run from public.festival_monitor_runs where finished_at is null;
  if p_run is not null and p_run is distinct from v_run then return null; end if;

  if v_run is null then
    with candidates as materialized (
      select source.festival_id, source.scope, previous.available_at as last_checked
      from jsonb_to_recordset(p_sources) as source(festival_id integer, scope text, urls jsonb, interval_hours integer)
      join public.festivals festival on festival.id = source.festival_id and festival.is_published is not false
      left join lateral (
        select job.available_at, job.result -> 'sourceUrls' as urls
        from public.festival_monitor_jobs job
        where job.festival_id = source.festival_id and job.scope = source.scope and job.status in ('complete', 'blocked')
        order by job.available_at desc, job.run_id desc limit 1
      ) previous on true
      where previous.urls is null or not (previous.urls @> source.urls and source.urls @> previous.urls)
        or previous.available_at <= now() - make_interval(hours => source.interval_hours)
    ), selected as (
      select festival_id
      from candidates
      group by festival_id
      order by bool_or(last_checked is null) desc, min(last_checked) nulls first, festival_id
      limit 5
    )
    select jsonb_agg(jsonb_build_object('festival_id', candidate.festival_id, 'scope', candidate.scope))
    into v_due from candidates candidate join selected using (festival_id);
    if v_due is null then return null; end if;
    v_run := public.start_festival_monitor_run('due', v_due);
  end if;

  if exists (
    select 1 from public.festival_monitor_jobs
    where run_id = v_run and status = 'running' and lease_expires_at > now()
  ) then return null; end if;
  return public.claim_due_festival_monitor_job(p_sources);
end;
$$;

revoke all on function public.claim_manual_festival_monitor_job(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.claim_manual_festival_monitor_job(jsonb, uuid) to service_role;

create or replace function public.read_festival_monitor_progress()
returns jsonb language sql stable security definer set search_path = '' as $$
  with latest as (
    select * from public.festival_monitor_runs order by started_at desc, id desc limit 1
  ), jobs as materialized (
    select job.* from public.festival_monitor_jobs job join latest on latest.id = job.run_id
  ), festivals as (
    select festival_id, bool_and(status in ('complete', 'blocked')) as settled from jobs group by festival_id
  ), proposals as (
    select distinct finding -> 'proposal' ->> 'proposalId' as id
    from jobs cross join lateral jsonb_array_elements(coalesce(result -> 'findings', '[]'::jsonb)) finding
    where finding -> 'proposal' ->> 'proposalId' is not null
  )
  select jsonb_build_object(
    'id', run.id, 'mode', run.mode, 'startedAt', run.started_at, 'finishedAt', run.finished_at,
    'total', count(*),
    'queued', count(*) filter (where job.status = 'queued' or (job.status = 'running' and job.lease_expires_at <= now())),
    'running', count(*) filter (where job.status = 'running' and job.lease_expires_at > now()),
    'complete', count(*) filter (where job.status = 'complete'),
    'blocked', count(*) filter (where job.status = 'blocked'),
    'nextReadyAt', min(case when job.status = 'queued' then job.available_at when job.status = 'running' then job.lease_expires_at end),
    'festivalTotal', (select count(*) from festivals),
    'festivalSettled', (select count(*) from festivals where settled),
    'proposalIds', coalesce((select jsonb_agg(id order by id) from proposals), '[]'::jsonb),
    'changedSources', coalesce(sum(jsonb_array_length(jsonb_path_query_array(job.result, '$.findings[*] ? (@.outcome == "source_changed")'))), 0)
  )
  from latest run join jobs job on job.run_id = run.id
  group by run.id, run.mode, run.started_at, run.finished_at;
$$;
