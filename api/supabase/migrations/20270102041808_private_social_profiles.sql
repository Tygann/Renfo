-- Optional profile details, separate from public identity. No client table
-- access. Sharing is off by default; accepted friends are the only audience.
create table renfo_friends_private.social_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  persona text not null default '' check(char_length(persona)<=60),
  interests text not null default '' check(char_length(interests)<=160),
  home_faire_id integer references public.festivals(id) on delete set null,
  favorite_faire_ids integer[] not null default '{}' check(cardinality(favorite_faire_ids)<=10),
  share_profile boolean not null default false,
  share_visits boolean not null default false check(not share_visits or share_profile),
  revision integer not null default 1 check(revision>0),
  last_request_id uuid not null,
  last_request_digest text not null check(length(last_request_digest)=64)
);
alter table renfo_friends_private.social_profiles enable row level security;
revoke all on renfo_friends_private.social_profiles from public,anon,authenticated;
grant select,insert,update,delete on renfo_friends_private.social_profiles to service_role;
create table renfo_friends_private.social_profile_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  revision integer not null,
  reason text not null check(reason in ('harassment','objectionable','spam','other')),
  snapshot text not null check(char_length(snapshot)<=222),
  created_at timestamptz not null default now(),
  unique(reporter_id,target_id,revision)
);
create index social_profile_report_queue on renfo_friends_private.social_profile_reports(created_at,id);
alter table renfo_friends_private.social_profile_reports enable row level security;
revoke all on renfo_friends_private.social_profile_reports from public,anon,authenticated;
grant select,insert,update,delete on renfo_friends_private.social_profile_reports to service_role;

create function public.renfo_social_profile_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare target uuid; own boolean; p renfo_friends_private.social_profiles%rowtype;
    persona_ text; interests_ text; home_ integer; favorites_ integer[]; share_ boolean; visits_ boolean;
    rev integer; rid uuid; digest_ text; result jsonb; home_json jsonb; favorites_json jsonb; visits_json jsonb;
    report_ renfo_friends_private.social_profile_reports%rowtype; reason_ text; action_ text; attempts integer;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in'); end if;
 if op not in ('read','save','hide','friend','report','reports','resolve') then return jsonb_build_object('error','invalid_request'); end if;
 if op in ('reports','resolve') then
  if not exists(select 1 from public.profiles pr where pr.id=actor and pr.role='admin') then return jsonb_build_object('error','unavailable'); end if;
  if op='reports' then
   select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'reason',q.reason,'snapshot',q.snapshot,'createdAt',q.created_at) order by q.created_at,q.id),'[]'::jsonb)
    into result from(select r.id,r.reason,r.snapshot,r.created_at from renfo_friends_private.social_profile_reports r order by r.created_at,r.id limit 20)q;
   return jsonb_build_object('reports',result);
  end if;
  rid:=(args->>'reportId')::uuid;action_:=args->>'action';
  if rid is null or action_ is null or action_ not in ('dismiss','remove') then return jsonb_build_object('error','invalid_request');end if;
  select * into report_ from renfo_friends_private.social_profile_reports r where r.id=rid;
  if not found then return jsonb_build_object('ok',true);end if;
  -- Acquire the same profile lock before altering reported content, then
  -- recheck the report. Never remove a more recent profile revision.
  perform pg_advisory_xact_lock(hashtextextended(report_.target_id::text,61));
  select * into report_ from renfo_friends_private.social_profile_reports r where r.id=rid;
  if not found then return jsonb_build_object('ok',true);end if;
  if action_='remove' then
   update renfo_friends_private.social_profiles sp set persona='',interests='',share_profile=false,share_visits=false,revision=revision+1
    where sp.user_id=report_.target_id and sp.revision=report_.revision;
  end if;
  delete from renfo_friends_private.social_profile_reports r where r.id=rid;
  return jsonb_build_object('ok',true);
 end if;
 own:=op in ('read','save','hide');
 target:=case when own then actor else (args->>'targetId')::uuid end;
 if target is null or (not own and target=actor) then return jsonb_build_object('error','invalid_request'); end if;
 if not own then
  -- Same sorted-pair lock used by Friend mutations; a block/unfriend
  -- cannot race the profile authorization or report snapshot.
  if op='report' then perform pg_advisory_xact_lock(hashtextextended(actor::text,3));end if;
  perform pg_advisory_xact_lock(hashtextextended(least(actor,target)::text||':'||greatest(actor,target)::text,4));
  if not renfo_meetups_private.are_friends(actor,target) then return jsonb_build_object('error','unavailable'); end if;
 end if;
 if op in ('save','hide','report') then perform pg_advisory_xact_lock(hashtextextended(target::text,61));
 else perform pg_advisory_xact_lock_shared(hashtextextended(target::text,61)); end if;
 select * into p from renfo_friends_private.social_profiles sp where sp.user_id=target;
 if op='report' then
  if p.user_id is null or not p.share_profile then return jsonb_build_object('error','unavailable'); end if;
  rev:=(args->>'revision')::integer;reason_:=args->>'reason';
  if rev is distinct from p.revision then return jsonb_build_object('error','refresh_required'); end if;
  if reason_ is null or reason_ not in ('harassment','objectionable','spam','other') then return jsonb_build_object('error','invalid_request');end if;
  -- No reporter roster and no visit history is duplicated in a report.
  if exists(select 1 from renfo_friends_private.social_profile_reports r where r.reporter_id=actor and r.target_id=target and r.revision=rev) then
    return jsonb_build_object('ok',true);
  end if;
  insert into renfo_friends_private.quota as q values(actor,'mutation',1,now()+interval '15 minutes')
   on conflict on constraint quota_pkey do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,
   until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
  if attempts>20 then return jsonb_build_object('error','try_later');end if;
  insert into renfo_friends_private.social_profile_reports(reporter_id,target_id,revision,reason,snapshot)
   values(actor,target,p.revision,reason_,p.persona||chr(10)||p.interests) on conflict do nothing;
  return jsonb_build_object('ok',true);
 end if;
 if op='hide' then
  -- Advance even if the profile wasn't shared yet; a delayed, ambiguous
  -- first save must not be able to turn sharing back on after this command.
  insert into renfo_friends_private.social_profiles(user_id,last_request_id,last_request_digest)
    values(actor,gen_random_uuid(),repeat('0',64))
    on conflict(user_id) do update set share_profile=false,share_visits=false,revision=renfo_friends_private.social_profiles.revision+1
    returning * into p;
 end if;
 if op='save' then
  if jsonb_typeof(args->'persona') is distinct from 'string' or jsonb_typeof(args->'interests') is distinct from 'string'
    or jsonb_typeof(args->'favoriteFaireIds') is distinct from 'array' or jsonb_array_length(args->'favoriteFaireIds')>10
    or jsonb_typeof(args->'shareProfile') is distinct from 'boolean' or jsonb_typeof(args->'shareVisitHistory') is distinct from 'boolean'
    or jsonb_typeof(args->'homeFaireId') not in ('number','null') or not(args ? 'homeFaireId')
    or jsonb_typeof(args->'revision') is distinct from 'number' then return jsonb_build_object('error','invalid_request'); end if;
  rid:=(args->>'requestId')::uuid;rev:=(args->>'revision')::integer;digest_:=encode(sha256(convert_to(args::text,'UTF8')),'hex');
  persona_:=btrim(args->>'persona');interests_:=btrim(args->>'interests');home_:=(args->>'homeFaireId')::integer;
  share_:=(args->>'shareProfile')::boolean;visits_:=(args->>'shareVisitHistory')::boolean;
  if rid is null or rev is null or rev<0 or char_length(persona_)>60 or char_length(interests_)>160 or (visits_ and not share_)
    or exists(select 1 from jsonb_array_elements(args->'favoriteFaireIds') v where jsonb_typeof(v) is distinct from 'number') then return jsonb_build_object('error','invalid_request');end if;
  if not renfo_guilds_private.safe_content(persona_) or not renfo_guilds_private.safe_content(interests_) then return jsonb_build_object('error','content_rejected');end if;
  select coalesce(array_agg(distinct x::integer order by x::integer),'{}'::integer[]) into favorites_ from jsonb_array_elements_text(args->'favoriteFaireIds') v(x);
  if cardinality(favorites_)<>jsonb_array_length(args->'favoriteFaireIds') or
    (home_ is not null and not exists(select 1 from public.festivals f where f.id=home_ and f.is_published is not false)) or
    exists(select 1 from unnest(favorites_) x where not exists(select 1 from public.festivals f where f.id=x and f.is_published is not false))
    then return jsonb_build_object('error','invalid_request');end if;
  if p.last_request_id=rid then
   if p.last_request_digest is distinct from digest_ then return jsonb_build_object('error','refresh_required');end if;
   -- Same receipt returns current revision; never resurrect removed content.
   if p.revision<>rev+1 then return jsonb_build_object('error','refresh_required');end if;
  else
   if coalesce(p.revision,0)<>rev then return jsonb_build_object('error','refresh_required');end if;
   insert into renfo_friends_private.social_profiles(user_id,persona,interests,home_faire_id,favorite_faire_ids,share_profile,share_visits,revision,last_request_id,last_request_digest)
    values(actor,persona_,interests_,home_,favorites_,share_,visits_,rev+1,rid,digest_)
    on conflict(user_id) do update set persona=excluded.persona,interests=excluded.interests,home_faire_id=excluded.home_faire_id,
     favorite_faire_ids=excluded.favorite_faire_ids,share_profile=excluded.share_profile,share_visits=excluded.share_visits,
     revision=excluded.revision,last_request_id=excluded.last_request_id,last_request_digest=excluded.last_request_digest
    returning * into p;
  end if;
 end if;
 if not own and (p.user_id is null or not p.share_profile) then return jsonb_build_object('profile',null);end if;
 select jsonb_build_object('id',f.id,'name',f.name) into home_json from public.festivals f where f.id=p.home_faire_id and f.is_published is not false;
 select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name) order by f.name,f.id),'[]'::jsonb) into favorites_json
   from public.festivals f where f.id=any(p.favorite_faire_ids) and f.is_published is not false;
 result:=jsonb_build_object('persona',coalesce(p.persona,''),'interests',coalesce(p.interests,''),'homeFaire',home_json,'favoriteFaires',favorites_json,'revision',coalesce(p.revision,0));
 if own then result:=result||jsonb_build_object('shareProfile',coalesce(p.share_profile,false),'shareVisitHistory',coalesce(p.share_visits,false));end if;
 if p.share_visits and p.share_profile then
  -- Historic check-ins are voluntary to disclose, delayed and minimized.
  -- Never return precise check-in time, distance or validation data.
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'name',q.name,'year',q.attendance_year) order by q.attendance_year desc,q.name,q.id),'[]'::jsonb) into visits_json
    from(select f.id,f.name,c.attendance_year from public.festival_checkins c join public.festivals f on f.id=c.festival_id
     where c.user_id=target and c.checked_in_at<=now()-interval '7 days' and f.is_published is not false
     order by c.attendance_year desc,f.name,f.id limit 50)q;
  result:=result||jsonb_build_object('visits',visits_json);
 end if;
 return jsonb_build_object('profile',result);
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_social_profile_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_social_profile_command(uuid,text,jsonb) to service_role;
