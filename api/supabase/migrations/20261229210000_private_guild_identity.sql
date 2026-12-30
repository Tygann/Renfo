-- No automatic public identity: existing guilds retain their immutable IDs, tags
-- are unclaimed, and no member receives a primary/visible badge until opting in.
create function renfo_guilds_private.valid_tag(value text) returns boolean
language sql immutable security invoker set search_path='' as $$
 select coalesce(value collate "C" ~ '^[A-Z][A-Z0-9]{2,5}$' and value collate "C" !~ '[^A-Z0-9]'
  and value not in ('ADMIN','STAFF','RENFO','SYSTEM','MOD','MODS','HELP','OWNER','ROOT','NULL','NONE','SUPORT','SUPP','HATE','NAZI','KKK','HITLER','RAPE','FUCK','SHIT','SLUT','CUNT'),false)
$$;
revoke all on function renfo_guilds_private.valid_tag(text) from public,anon,authenticated;
grant execute on function renfo_guilds_private.valid_tag(text) to service_role;
alter table renfo_guilds_private.guilds add column tag text check(tag is null or renfo_guilds_private.valid_tag(tag));
alter table renfo_guilds_private.guilds add column crest text not null default 'oak' check(crest in ('oak','crown','stag','rose','moon','sun'));
alter table renfo_guilds_private.guilds add column tag_changed_at timestamptz;
alter table renfo_guilds_private.guilds add constraint guild_tag_epoch check(tag is null or tag_changed_at is not null);
create unique index guild_identity_tag_unique on renfo_guilds_private.guilds(tag) where tag is not null;
create table renfo_guilds_private.primary_guilds(
 user_id uuid primary key, guild_id uuid not null,
 visible boolean not null default false,
 foreign key(guild_id,user_id) references renfo_guilds_private.members(guild_id,user_id) on delete cascade
);
create index guild_primary_membership on renfo_guilds_private.primary_guilds(guild_id,user_id);
alter table renfo_guilds_private.primary_guilds enable row level security;
revoke all on renfo_guilds_private.primary_guilds from public,anon,authenticated;
grant select,insert,update,delete on renfo_guilds_private.primary_guilds to service_role;

-- Existing Friend audience stays unchanged. Only accepted friends with active
-- accounts, no bilateral block, current membership, an opted-in primary and
-- claimed tag can receive the minimal badge (never guild ID/member list).
create function public.renfo_guild_badges(actor uuid, targets uuid[]) returns jsonb
language sql security invoker set search_path='' stable as $$
 select case when renfo_friends_private.account_active(actor) and cardinality(targets)<=500 then
 coalesce((select jsonb_object_agg(p.user_id,jsonb_build_object('tag',g.tag,'crest',g.crest))
   from renfo_guilds_private.primary_guilds p
   join renfo_guilds_private.members m on (m.guild_id,m.user_id)=(p.guild_id,p.user_id)
   join renfo_guilds_private.guilds g on g.id=p.guild_id
   where p.user_id=any(targets) and p.visible and g.tag is not null
   and renfo_friends_private.account_active(p.user_id)
   and (p.user_id=actor or (not renfo_guilds_private.blocked(actor,p.user_id)
     and exists(select 1 from renfo_friends_private.edges e where e.low_id=least(actor,p.user_id) and e.high_id=greatest(actor,p.user_id) and e.accepted)))), '{}'::jsonb)
 else '{}'::jsonb end
$$;
revoke all on function public.renfo_guild_badges(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.renfo_guild_badges(uuid,uuid[]) to service_role;

-- Keep original guild command available to older Workers/builds. New Worker
-- uses this wrapper for identity and projects only member-authorized rows.
create function public.renfo_guild_identity_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare gid uuid; expected_gid uuid; rid uuid; old_receipt renfo_guilds_private.receipts%rowtype;
 g renfo_guilds_private.guilds%rowtype; pref renfo_guilds_private.primary_guilds%rowtype;
 result jsonb; enriched jsonb; tag_ text; crest_ text; attempts int; digest_ jsonb; err_constraint text;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if op='own_badge' then return jsonb_build_object('badge',public.renfo_guild_badges(actor,array[actor])->actor::text);end if;
 if op in ('list','detail') then
  result:=public.renfo_guild_command(actor,op,args);
  if result ? 'error' then return result;end if;
  select * into pref from renfo_guilds_private.primary_guilds p where p.user_id=actor;
  if op='list' then
   select coalesce(jsonb_agg(x.value||jsonb_build_object('tag',gl.tag,'crest',gl.crest) order by x.ordinality),'[]'::jsonb) into enriched
    from jsonb_array_elements(result->'guilds') with ordinality x(value,ordinality)
    join renfo_guilds_private.guilds gl on gl.id=(x.value->>'id')::uuid
    join renfo_guilds_private.members mm on mm.guild_id=gl.id and mm.user_id=actor;
   return jsonb_set(result,'{guilds}',enriched)||jsonb_build_object('primaryGuildId',pref.guild_id,'badgeVisible',coalesce(pref.visible,false));
  end if;
  gid:=(args->>'guildId')::uuid;
  select gl.* into g from renfo_guilds_private.guilds gl join renfo_guilds_private.members mm on mm.guild_id=gl.id and mm.user_id=actor where gl.id=gid;
  if not found then return jsonb_build_object('error','unavailable');end if;
  return jsonb_set(result,'{guild}',(result->'guild')||jsonb_build_object('tag',g.tag,'crest',g.crest,'tagChangedAt',g.tag_changed_at))
   ||jsonb_build_object('primaryGuildId',pref.guild_id,'badgeVisible',coalesce(pref.visible,false));
 end if;
 if op not in ('create','tag_availability','set_identity','set_primary','set_badge_visibility') then return public.renfo_guild_command(actor,op,args);end if;
 -- Old builds may create the preexisting unclaimed guild shape.
 if op='create' and not(args ? 'tag') then return public.renfo_guild_command(actor,op,args);end if;
 if op in ('create','tag_availability','set_identity') then
  if coalesce(args->>'tag','') collate "C" !~ '^[A-Za-z][A-Za-z0-9]{2,5}$' or coalesce(args->>'tag','') collate "C" ~ '[^A-Za-z0-9]' then return jsonb_build_object('error','invalid_tag');end if;
  tag_:=upper((args->>'tag') collate "C");
  if not renfo_guilds_private.valid_tag(tag_) or not renfo_guilds_private.safe_content(tag_) then return jsonb_build_object('error','invalid_tag');end if;
  args:=args||jsonb_build_object('tag',tag_);
  crest_:=args->>'crest';
  if op<>'tag_availability' and (crest_ is null or crest_ not in ('oak','crown','stag','rose','moon','sun')) then return jsonb_build_object('error','invalid_request');end if;
 end if;
 if op<>'tag_availability' then
  rid:=(args->>'requestId')::uuid;
  if rid is null then return jsonb_build_object('error','invalid_request');end if;
 end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
 if op='tag_availability' then
  insert into renfo_guilds_private.quota as q values(actor,1,now()+interval '15 minutes')
   on conflict(actor_id) do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
  if attempts>30 then return jsonb_build_object('error','try_later');end if;
  return jsonb_build_object('available',not exists(select 1 from renfo_guilds_private.guilds gl where gl.tag=tag_));
 end if;
 delete from renfo_guilds_private.receipts r where r.actor_id=actor and r.expires_at<=now();
 select * into old_receipt from renfo_guilds_private.receipts r where r.actor_id=actor and r.request_id=rid;
 if op='create' then
  -- Serialize tag claims across different guilds. Check collisions before
  -- attempting a create so failed guesses still consume the shared quota.
  if old_receipt.request_id is null then
   perform pg_advisory_xact_lock(hashtextextended(rid::text,32));
   perform pg_advisory_xact_lock(hashtextextended(tag_,33));
   if exists(select 1 from renfo_guilds_private.guilds gl where gl.tag=tag_) then
    insert into renfo_guilds_private.quota as q values(actor,1,now()+interval '15 minutes')
     on conflict(actor_id) do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
    return jsonb_build_object('error',case when attempts>30 then 'try_later' else 'tag_unavailable' end);
   end if;
  end if;
  -- Core command takes the same lock, validates metadata, creates membership
  -- and stores its receipt. A unique-tag collision rolls the whole wrapper back.
  result:=public.renfo_guild_command(actor,op,args);
  if result ? 'error' or old_receipt.request_id is not null then return result;end if;
  gid:=(result->>'guildId')::uuid;
  update renfo_guilds_private.guilds set tag=tag_,crest=crest_,tag_changed_at=now() where id=gid;
  return result;
 end if;
 digest_:=jsonb_build_object('digest',encode(sha256(convert_to(args::text,'UTF8')),'hex'));
 if old_receipt.request_id is not null then
  if old_receipt.op<>'identity:'||op or old_receipt.args<>digest_ then return jsonb_build_object('error','refresh_required');end if;
  return jsonb_build_object('ok',true,'guildId',old_receipt.guild_id);
 end if;
 gid:=(args->>'guildId')::uuid;
 if op='set_badge_visibility' then
  if jsonb_typeof(args->'visible') is distinct from 'boolean' then return jsonb_build_object('error','invalid_request');end if;
  expected_gid:=gid;
  select p.guild_id into gid from renfo_guilds_private.primary_guilds p where p.user_id=actor;
  if (args->>'visible')::boolean and (expected_gid is null or expected_gid is distinct from gid) then return jsonb_build_object('error','refresh_required');end if;
 end if;
 if gid is not null then
  perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
  select gl.* into g from renfo_guilds_private.guilds gl join renfo_guilds_private.members mm on mm.guild_id=gl.id and mm.user_id=actor where gl.id=gid;
  if not found then return jsonb_build_object('error','unavailable');end if;
 end if;
 if (op='set_primary' and gid is not null) or (op='set_badge_visibility' and (args->>'visible')::boolean) then
  insert into renfo_guilds_private.quota as q values(actor,1,now()+interval '15 minutes')
   on conflict(actor_id) do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
  if attempts>30 then return jsonb_build_object('error','try_later');end if;
 end if;
 if op='set_identity' then
  if gid is null or g.owner_id is distinct from actor then return jsonb_build_object('error','unavailable');end if;
  if not(args ? 'expectedTag') or g.tag is distinct from (args->>'expectedTag') then return jsonb_build_object('error','refresh_required');end if;
  if g.tag is distinct from tag_ and g.tag_changed_at>now()-interval '24 hours' then return jsonb_build_object('error','tag_rename_wait');end if;
  insert into renfo_guilds_private.quota as q values(actor,1,now()+interval '15 minutes')
   on conflict(actor_id) do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
  if attempts>30 then return jsonb_build_object('error','try_later');end if;
  perform pg_advisory_xact_lock(hashtextextended(tag_,33));
  if exists(select 1 from renfo_guilds_private.guilds gl where gl.tag=tag_ and gl.id<>gid) then return jsonb_build_object('error','tag_unavailable');end if;
  update renfo_guilds_private.guilds gl set tag=tag_,crest=crest_,tag_changed_at=case when gl.tag is distinct from tag_ then now() else gl.tag_changed_at end where gl.id=gid;
 elsif op='set_primary' then
  if gid is null then delete from renfo_guilds_private.primary_guilds p where p.user_id=actor;
  else insert into renfo_guilds_private.primary_guilds as p(user_id,guild_id) values(actor,gid)
   on conflict(user_id) do update set guild_id=excluded.guild_id,visible=case when p.guild_id=excluded.guild_id then p.visible else false end;
  end if;
 elsif op='set_badge_visibility' then
  if gid is null and (args->>'visible')::boolean then return jsonb_build_object('error','unavailable');end if;
  if (args->>'visible')::boolean and g.tag is null then return jsonb_build_object('error','tag_required');end if;
  update renfo_guilds_private.primary_guilds p set visible=(args->>'visible')::boolean where p.user_id=actor and p.guild_id=gid;
 end if;
 insert into renfo_guilds_private.receipts values(actor,rid,'identity:'||op,digest_,coalesce(gid,actor),now()+interval '24 hours');
 return jsonb_build_object('ok',true,'guildId',coalesce(gid,actor));
exception when unique_violation then
 get stacked diagnostics err_constraint=constraint_name;
 if err_constraint='guild_identity_tag_unique' then return jsonb_build_object('error','tag_unavailable');end if;
 return jsonb_build_object('error','refresh_required');
when invalid_text_representation then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_guild_identity_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_identity_command(uuid,text,jsonb) to service_role;
-- Badge reports share the existing moderation queue. Separate scope and exact
-- tag epoch preserve old moderator clients while never clearing a later tag.
alter table renfo_guilds_private.reports add column badge_only boolean not null default false;
alter table renfo_guilds_private.reports add column reported_tag text check(reported_tag is null or renfo_guilds_private.valid_tag(reported_tag));
alter table renfo_guilds_private.reports add column reported_tag_changed_at timestamptz;

create function public.renfo_guild_badge_report(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare target uuid; gid uuid; rid uuid; tag_ text; reason_ text; scope_id uuid; digest text; attempts int;
 g renfo_guilds_private.guilds%rowtype; receipt renfo_guilds_private.receipts%rowtype; report_ renfo_guilds_private.reports%rowtype;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if op<>'report_badge' then return jsonb_build_object('error','invalid_request');end if;
 target:=(args->>'targetId')::uuid;rid:=(args->>'requestId')::uuid;tag_:=args->>'observedTag';reason_:=args->>'reason';
 if target is null or target=actor or rid is null or not renfo_guilds_private.valid_tag(tag_)
  or coalesce(reason_,'') not in ('harassment','objectionable','spam','other') then return jsonb_build_object('error','invalid_request');end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
 digest:=encode(sha256(convert_to(args::text,'UTF8')),'hex');
 delete from renfo_guilds_private.receipts r where r.actor_id=actor and r.expires_at<=now();
 select * into receipt from renfo_guilds_private.receipts r where r.actor_id=actor and r.request_id=rid;
 if found then
  if receipt.op='report_badge' and receipt.args->>'digest'=digest then return jsonb_build_object('ok',true,'id',receipt.args->>'reportId');end if;
  return jsonb_build_object('error','refresh_required');
 end if;
 if exists(select 1 from renfo_guilds_private.reports r where r.id=rid) then return jsonb_build_object('error','refresh_required');end if;
 select p.guild_id into gid from renfo_guilds_private.primary_guilds p
  where p.user_id=target and p.visible and exists(select 1 from renfo_friends_private.edges e where e.low_id=least(actor,target) and e.high_id=greatest(actor,target) and e.accepted)
  and not renfo_guilds_private.blocked(actor,target);
 if gid is null then return jsonb_build_object('error','unavailable');end if;
 -- Match Guild membership/role and Friends block lock order. The share lock
 -- keeps the displayed primary/consent row stable until evidence commits.
 perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
 perform pg_advisory_xact_lock(hashtextextended(least(actor,target)::text||':'||greatest(actor,target)::text,4));
 select gl.* into g from renfo_guilds_private.primary_guilds p
  join renfo_guilds_private.members m on (m.guild_id,m.user_id)=(p.guild_id,p.user_id)
  join renfo_guilds_private.guilds gl on gl.id=p.guild_id
  where p.user_id=target and p.guild_id=gid and p.visible and gl.tag=tag_
  and renfo_friends_private.account_active(target)
  and not renfo_guilds_private.blocked(actor,target)
  and exists(select 1 from renfo_friends_private.edges e where e.low_id=least(actor,target) and e.high_id=greatest(actor,target) and e.accepted)
  for share of p;
 if not found then return jsonb_build_object('error','unavailable');end if;
 -- Scope is the exact reported tag epoch, not the guild itself. Different
 -- badges/renames are distinct evidence; repeated reports deduplicate.
 scope_id:=substr(encode(sha256(convert_to(gid::text||':'||g.tag||':'||extract(epoch from g.tag_changed_at)::text,'UTF8')),'hex'),1,32)::uuid;
 select * into report_ from renfo_guilds_private.reports r where r.reporter_id=actor and r.guild_id=gid and r.kind='guild' and r.target_id=scope_id and r.badge_only;
 if found and report_.status='pending' then
  insert into renfo_guilds_private.receipts values(actor,rid,'report_badge',jsonb_build_object('digest',digest,'reportId',report_.id),gid,now()+interval '24 hours');
  return jsonb_build_object('ok',true,'id',report_.id);
 end if;
 insert into renfo_guilds_private.quota as q values(actor,1,now()+interval '15 minutes')
  on conflict(actor_id) do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
 if attempts>45 then return jsonb_build_object('error','try_later');end if;
 insert into renfo_guilds_private.reports(id,reporter_id,guild_id,kind,target_id,reason,reported_text,badge_only,reported_tag,reported_tag_changed_at)
  values(rid,actor,gid,'guild',scope_id,reason_,'Guild tag: '||g.tag,true,g.tag,g.tag_changed_at)
  on conflict(reporter_id,guild_id,kind,target_id) do update set status='pending',reason=excluded.reason,reported_text=excluded.reported_text,reported_tag=excluded.reported_tag,reported_tag_changed_at=excluded.reported_tag_changed_at,created_at=now(),reviewed_at=null,reviewed_by=null
  returning * into report_;
 insert into renfo_guilds_private.receipts values(actor,rid,'report_badge',jsonb_build_object('digest',digest,'reportId',report_.id),gid,now()+interval '24 hours');
 return jsonb_build_object('ok',true,'id',report_.id);
exception when invalid_text_representation then return jsonb_build_object('error','invalid_request');end;$$;
revoke all on function public.renfo_guild_badge_report(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_badge_report(uuid,text,jsonb) to service_role;

-- Existing moderator workflow now preserves tag evidence and limits badge removals to the exact reported identity.
create or replace function renfo_guilds_private.purge_report_snapshots() returns void
language sql security invoker set search_path='' as $$
 update renfo_guilds_private.reports set reported_text=null,reported_tag=null,reported_tag_changed_at=null
 where status<>'pending' and reported_text is not null and reviewed_at<=now()-interval '30 days'
$$;
revoke all on function renfo_guilds_private.purge_report_snapshots() from public,anon,authenticated;
grant execute on function renfo_guilds_private.purge_report_snapshots() to service_role;
create or replace function renfo_guilds_private.report_target(gid uuid, kind_ text, target uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if kind_='guild' then
  select jsonb_build_object('text',g.name||E'\n'||g.description||case when g.tag is not null then E'\nTag: '||g.tag else '' end,'authorId',g.owner_id,'tag',g.tag,'tagChangedAt',g.tag_changed_at) into result from renfo_guilds_private.guilds g where g.id=gid and g.id=target;
 elsif kind_='member' then
  select jsonb_build_object('text',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'authorId',m.user_id) into result
  from renfo_guilds_private.members m join public.profiles p on p.id=m.user_id where m.guild_id=gid and m.user_id=target;
 elsif kind_='event' and to_regclass('renfo_guilds_private.events') is not null then
  execute 'select jsonb_build_object(''text'',p.body||chr(10)||''Meeting spot: ''||coalesce(e.meeting_spot,''''),''authorId'',p.author_id)
    from renfo_guilds_private.posts p join renfo_guilds_private.events e on e.id=p.id where p.guild_id=$1 and p.id=$2 and p.kind=''event''' into result using gid,target;
 elsif kind_='post' and to_regclass('renfo_guilds_private.posts') is not null then
  execute 'select jsonb_build_object(''text'',p.body,''authorId'',p.author_id) from renfo_guilds_private.posts p where p.guild_id=$1 and p.id=$2 and p.kind=''post''' into result using gid,target;
 elsif kind_='comment' and to_regclass('renfo_guilds_private.comments') is not null then
  execute 'select jsonb_build_object(''text'',c.body,''authorId'',c.author_id) from renfo_guilds_private.comments c join renfo_guilds_private.posts p on p.id=c.post_id where p.guild_id=$1 and c.id=$2' into result using gid,target;
 end if;
 return result;
end;$$;
revoke all on function renfo_guilds_private.report_target(uuid,text,uuid) from public,anon,authenticated;
grant execute on function renfo_guilds_private.report_target(uuid,text,uuid) to service_role;
create or replace function public.renfo_guild_report_command(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare gid uuid; target uuid; rid uuid; kind_ text; reason_ text; action_ text; report_ renfo_guilds_private.reports%rowtype; result jsonb; content jsonb; attempts integer; authorized boolean; receipt renfo_guilds_private.receipts%rowtype; digest text;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if op='report' then
  gid:=(args->>'guildId')::uuid; target:=(args->>'targetId')::uuid; rid:=(args->>'requestId')::uuid;kind_:=args->>'kind';reason_:=args->>'reason';
  if gid is null or target is null or rid is null or coalesce(kind_,'') not in ('guild','member','post','comment','event') or coalesce(reason_,'') not in ('harassment','objectionable','spam','other') then return jsonb_build_object('error','invalid_request');end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
  perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
  if not exists(select 1 from renfo_guilds_private.members m where m.guild_id=gid and m.user_id=actor) then return jsonb_build_object('error','unavailable');end if;
  digest:=encode(sha256(convert_to(args::text,'UTF8')),'hex');
  delete from renfo_guilds_private.receipts r where r.actor_id=actor and r.expires_at<=now();
  select * into receipt from renfo_guilds_private.receipts r where r.actor_id=actor and r.request_id=rid;
  if found then
    if receipt.op='report' and receipt.args->>'digest'=digest then return jsonb_build_object('ok',true,'id',receipt.args->>'reportId');end if;
    return jsonb_build_object('error','refresh_required');
  end if;
  select * into report_ from renfo_guilds_private.reports r where r.id=rid;
  if found then
    if report_.reporter_id=actor and report_.guild_id=gid and report_.kind=kind_ and report_.target_id=target and report_.reason=reason_ then return jsonb_build_object('ok',true,'id',report_.id);end if;
    return jsonb_build_object('error','refresh_required');
  end if;
  select * into report_ from renfo_guilds_private.reports r where r.reporter_id=actor and r.guild_id=gid and r.kind=kind_ and r.target_id=target;
  if found and report_.status='pending' then
    insert into renfo_guilds_private.receipts(actor_id,request_id,op,args,guild_id,expires_at) values(actor,rid,'report',jsonb_build_object('digest',digest,'reportId',report_.id),gid,now()+interval '24 hours');
    return jsonb_build_object('ok',true,'id',report_.id);
  end if;
  content:=renfo_guilds_private.report_target(gid,kind_,target);
  if content is null or (content->>'authorId')::uuid=actor then return jsonb_build_object('error','unavailable');end if;
  -- Do not reveal hidden target content or reporter information. Reports by a
  -- member who subsequently blocks the target are allowed for safety.
  insert into renfo_guilds_private.quota as q values(actor,1,now()+interval '15 minutes')
  on conflict(actor_id) do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,
  until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
  if attempts>45 then return jsonb_build_object('error','try_later');end if;
  insert into renfo_guilds_private.reports(id,reporter_id,guild_id,kind,target_id,reason,reported_text,reported_tag,reported_tag_changed_at)
   values(rid,actor,gid,kind_,target,reason_,left(content->>'text',4000),content->>'tag',(content->>'tagChangedAt')::timestamptz)
   on conflict(reporter_id,guild_id,kind,target_id) do update set status='pending',reason=excluded.reason,reported_text=excluded.reported_text,reported_tag=excluded.reported_tag,reported_tag_changed_at=excluded.reported_tag_changed_at,created_at=now(),reviewed_at=null,reviewed_by=null
   returning * into report_;
  insert into renfo_guilds_private.receipts(actor_id,request_id,op,args,guild_id,expires_at) values(actor,rid,'report',jsonb_build_object('digest',digest,'reportId',report_.id),gid,now()+interval '24 hours');
  return jsonb_build_object('ok',true,'id',report_.id);
 end if;
 if op not in ('list','resolve') then return jsonb_build_object('error','invalid_request');end if;
 select exists(select 1 from public.profiles p where p.id=actor and p.role='admin') into authorized;
 if not authorized then return jsonb_build_object('error','not_authorized');end if;
 if op='list' then
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'kind',q.kind,'reason',q.reason,'createdAt',q.created_at,'guildName',q.name,'content',q.reported_text,'badgeOnly',q.badge_only) order by q.created_at,q.id),'[]'::jsonb) into result
  from(select r.id,r.kind,r.reason,r.created_at,g.name,r.reported_text,r.badge_only
   from renfo_guilds_private.reports r join renfo_guilds_private.guilds g on g.id=r.guild_id
   where r.status='pending' order by r.created_at,r.id limit 20) q;
  return jsonb_build_object('items',result);
 end if;
 rid:=(args->>'reportId')::uuid;action_:=args->>'action';
 if rid is null or coalesce(action_,'') not in ('dismiss','remove') then return jsonb_build_object('error','invalid_request');end if;
 select * into report_ from renfo_guilds_private.reports r where r.id=rid;
 if not found then return jsonb_build_object('error','unavailable');end if;
 perform pg_advisory_xact_lock(hashtextextended(report_.guild_id::text,32));
 select * into report_ from renfo_guilds_private.reports r where r.id=rid for update;
 if not found then return jsonb_build_object('error','unavailable');end if;
 if not exists(select 1 from public.profiles p where p.id=actor and p.role='admin') then return jsonb_build_object('error','not_authorized');end if;
 if report_.status<>'pending' then
  if (report_.status='dismissed' and action_='dismiss') or (report_.status='removed' and action_='remove') then return jsonb_build_object('ok',true,'id',rid);end if;
  return jsonb_build_object('error','refresh_required');
 end if;
 if action_='remove' then
  if report_.kind='guild' then
   if not report_.badge_only then
    update renfo_guilds_private.guilds set name='Moderated Guild',description='' where id=report_.guild_id;
   end if;
   -- Resolve only the reported tag epoch. A later corrected tag stays intact,
   -- and a badge report never changes guild name, description or membership.
   if report_.reported_tag is not null then
    update renfo_guilds_private.guilds gl set tag=null,tag_changed_at=now()
     where gl.id=report_.guild_id and gl.tag=report_.reported_tag and gl.tag_changed_at is not distinct from report_.reported_tag_changed_at;
    if found then update renfo_guilds_private.primary_guilds set visible=false where guild_id=report_.guild_id;end if;
   end if;
  elsif report_.kind='member' then
   update renfo_guilds_private.guilds set owner_id=null where id=report_.guild_id and owner_id=report_.target_id;
   delete from renfo_guilds_private.invites where guild_id=report_.guild_id and (target_id=report_.target_id or sender_id=report_.target_id);
   delete from renfo_guilds_private.links where guild_id=report_.guild_id and issuer_id=report_.target_id;
   delete from renfo_guilds_private.members where guild_id=report_.guild_id and user_id=report_.target_id;
  elsif report_.kind in ('post','event') and to_regclass('renfo_guilds_private.posts') is not null then
   execute 'delete from renfo_guilds_private.posts where guild_id=$1 and id=$2 and kind=$3' using report_.guild_id,report_.target_id,report_.kind;
  elsif report_.kind='comment' and to_regclass('renfo_guilds_private.comments') is not null then
   execute 'delete from renfo_guilds_private.comments c using renfo_guilds_private.posts p where c.post_id=p.id and p.guild_id=$1 and c.id=$2' using report_.guild_id,report_.target_id;
  end if;
  update renfo_guilds_private.reports set status='removed',reviewed_at=now(),reviewed_by=actor where guild_id=report_.guild_id and kind=report_.kind and target_id=report_.target_id and status='pending';
 else update renfo_guilds_private.reports set status='dismissed',reviewed_at=now(),reviewed_by=actor where id=rid;end if;
 return jsonb_build_object('ok',true,'id',rid);
exception when invalid_text_representation then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_guild_report_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_report_command(uuid,text,jsonb) to service_role;
