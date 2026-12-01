create or replace function public.read_festival_monitor_progress()
returns jsonb language sql stable security definer set search_path = '' as $$
  with latest as (
    select * from public.festival_monitor_runs order by started_at desc, id desc limit 1
  ), jobs as materialized (
    select job.* from public.festival_monitor_jobs job join latest on latest.id = job.run_id
  ), festivals as (
    select festival_id, bool_and(status in ('complete', 'blocked')) as settled from jobs group by festival_id
  ), next_retry as (
    select pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'festivalName', festival.name,
      'reason', case
        when finding.value -> 'proposal' ->> 'outcome' in (
          'assets_proposal_unavailable', 'details_proposal_unavailable', 'schedule_proposal_unavailable'
        ) then 'proposal_unavailable'
        when finding.value ->> 'outcome' in (
          'source_network_error', 'source_http_error', 'source_read_error'
        ) then finding.value ->> 'outcome'
      end
    )) as detail
    from jobs job
    left join public.festivals festival on festival.id = job.festival_id
    left join lateral (
      select entry.value
      from pg_catalog.jsonb_array_elements(coalesce(job.result -> 'findings', '[]'::jsonb))
        with ordinality as entry(value, position)
      where entry.value -> 'retryable' = 'true'::jsonb
      order by entry.position
      limit 1
    ) finding on true
    where job.status = 'queued' and job.attempts > 0
    order by job.available_at, job.festival_id, job.scope
    limit 1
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
    'nextRetry', (select detail from next_retry),
    'festivalTotal', (select count(*) from festivals),
    'festivalSettled', (select count(*) from festivals where settled),
    'proposalIds', coalesce((select jsonb_agg(id order by id) from proposals), '[]'::jsonb),
    'changedSources', coalesce(sum(jsonb_array_length(jsonb_path_query_array(job.result, '$.findings[*] ? (@.outcome == "source_changed")'))), 0)
  )
  from latest run join jobs job on job.run_id = run.id
  group by run.id, run.mode, run.started_at, run.finished_at;
$$;
