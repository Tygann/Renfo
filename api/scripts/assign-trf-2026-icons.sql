-- Owner-authorized icon assignment; preserve dates and record a before/after audit.
begin;
set local lock_timeout='5s';
do $$
declare target uuid; festival bigint; previous jsonb; applied jsonb;
begin
 select id into strict festival from public.festivals where id=1 for update;
 if exists(select 1 from public.festival_schedule_revisions where festival_id=festival and applied_values->>'maintenance_key'='trf-2026-icons-20260927') then return; end if;
 select id into strict target from public.festival_seasons where festival_id=festival and start_date='2026-10-10' and end_date='2026-11-29';
 select jsonb_build_object('dates',jsonb_agg(to_jsonb(d) order by d.id)) into previous from public.festival_dates d where season_id=target and record_kind='opening';
 update public.festival_dates set icon=case theme
 when 'Oktoberfest' then 'beer' when '1001 Dreams' then 'sparkles'
 when 'Pirate Adventure' then 'anchor' when 'All Hallows Eve' then 'ghost'
 when 'Heroes and Villains' then 'shield' when 'Barbarian Invasion' then 'swords'
 when 'Highland Fling' then 'flag' when 'Celtic Christmas' then 'tree-pine' end,
 updated_at=now()
 where season_id=target and record_kind='opening' and icon is null
 and theme in ('Oktoberfest','1001 Dreams','Pirate Adventure','All Hallows Eve','Heroes and Villains','Barbarian Invasion','Highland Fling','Celtic Christmas');
 select jsonb_build_object('dates',jsonb_agg(to_jsonb(d) order by d.id),'maintenance_key','trf-2026-icons-20260927','authorization','Owner approved curated event icons in Codex chat') into applied from public.festival_dates d where season_id=target and record_kind='opening';
 insert into public.festival_schedule_revisions(festival_id,season_id,previous_values,applied_values) values(festival,target,previous,applied);
 update public.festivals set schedule_version=schedule_version+1,modified=now() where id=festival;
end $$;
commit;
