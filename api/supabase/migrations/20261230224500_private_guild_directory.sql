-- Authenticated, owner-opt-in directory and explicit join requests. Existing guilds
-- remain private; existing invitations and member/location authorization are unchanged.
alter table renfo_guilds_private.guilds add column discoverable boolean not null default false;
create index guild_directory_cursor on renfo_guilds_private.guilds(id) where discoverable;
create table renfo_guilds_private.join_requests (
 id uuid primary key, guild_id uuid not null references renfo_guilds_private.guilds(id) on delete cascade,
 applicant_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(), unique(guild_id,applicant_id)
);
create index guild_directory_applicant on renfo_guilds_private.join_requests(applicant_id,id);
create index guild_directory_pending on renfo_guilds_private.join_requests(guild_id,id);
create table renfo_guilds_private.directory_hidden (
 actor_id uuid not null references auth.users(id) on delete cascade,
 guild_id uuid not null references renfo_guilds_private.guilds(id) on delete cascade, primary key(actor_id,guild_id)
);
create table renfo_guilds_private.directory_quota (
 actor_id uuid primary key references auth.users(id) on delete cascade,
 attempts int not null, until_at timestamptz not null
);
alter table renfo_guilds_private.join_requests enable row level security;
alter table renfo_guilds_private.directory_hidden enable row level security;
alter table renfo_guilds_private.directory_quota enable row level security;
revoke all on renfo_guilds_private.join_requests,renfo_guilds_private.directory_hidden,renfo_guilds_private.directory_quota from public,anon,authenticated;
grant select,insert,update,delete on renfo_guilds_private.join_requests,renfo_guilds_private.directory_hidden,renfo_guilds_private.directory_quota to service_role;

-- Ownership changes need new explicit consent. Unlisting destroys pending requests,
-- not members or invite tokens. Existing guild commands already serialize on guild lock32.
create function renfo_guilds_private.reset_directory() returns trigger
language plpgsql security invoker set search_path='' as $$ begin
 if new.owner_id is distinct from old.owner_id or new.tag is null then new.discoverable:=false;end if;
 if old.discoverable and not new.discoverable then delete from renfo_guilds_private.join_requests where guild_id=old.id;end if;
 return new;
end;$$;
create trigger reset_guild_directory before update of owner_id,discoverable,tag on renfo_guilds_private.guilds for each row execute function renfo_guilds_private.reset_directory();
create function renfo_guilds_private.clear_join_on_membership() returns trigger
language plpgsql security invoker set search_path='' as $$ begin
 delete from renfo_guilds_private.join_requests where guild_id=new.guild_id and applicant_id=new.user_id;return new;
end;$$;
create trigger clear_join_on_membership after insert on renfo_guilds_private.members for each row execute function renfo_guilds_private.clear_join_on_membership();
-- The social block command holds pair lock4. Do not acquire a guild lock from this trigger:
-- request/approval takes guild32 then pair4, and only accesses pending rows after pair4.
create function renfo_guilds_private.clear_owner_block_join() returns trigger
language plpgsql security invoker set search_path='' as $$ begin
 delete from renfo_guilds_private.join_requests j using renfo_guilds_private.guilds g where g.id=j.guild_id and ((g.owner_id=new.actor and j.applicant_id=new.target) or (g.owner_id=new.target and j.applicant_id=new.actor));return new;
end;$$;
create trigger clear_owner_block_join after insert on renfo_friends_private.blocks for each row execute function renfo_guilds_private.clear_owner_block_join();
create function renfo_guilds_private.unlist_moderated_guild() returns trigger
language plpgsql security invoker set search_path='' as $$ begin
 if new.kind='guild' and not new.badge_only and new.status='removed' and old.status is distinct from new.status then update renfo_guilds_private.guilds set discoverable=false where id=new.guild_id;end if;return new;
end;$$;
create trigger unlist_moderated_guild after update of status on renfo_guilds_private.reports for each row execute function renfo_guilds_private.unlist_moderated_guild();
create function renfo_guilds_private.directory_visible(gid uuid,viewer uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from renfo_guilds_private.guilds g where g.id=gid and g.discoverable and g.tag is not null
 and renfo_friends_private.account_active(g.owner_id) and not renfo_guilds_private.blocked(viewer,g.owner_id)
 and not exists(select 1 from renfo_guilds_private.members m where m.guild_id=g.id and m.user_id=viewer)
 and not exists(select 1 from renfo_guilds_private.directory_hidden h where h.guild_id=g.id and h.actor_id=viewer))
$$;
create function renfo_guilds_private.directory_card(gid uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',g.id,'name',g.name,'tag',g.tag,'crest',g.crest,'memberCount',(select count(*) from renfo_guilds_private.members m where m.guild_id=gid and renfo_friends_private.account_active(m.user_id)))||renfo_guilds_private.emblem_fields(g.crest,g.emblem_color,g.emblem_shape)
 from renfo_guilds_private.guilds g where g.id=gid
$$;
create function public.renfo_guild_directory_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
<<cmd>>
declare gid uuid;rid uuid;jid uuid;after_id uuid;target uuid;g renfo_guilds_private.guilds%rowtype;j renfo_guilds_private.join_requests%rowtype;receipt renfo_guilds_private.receipts%rowtype;result jsonb;count_ int;manage boolean;query_ text;reason_ text;pair_key bigint; t timestamptz:=now();
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if op not in ('search','detail','visibility','set_discoverable','request','withdraw','my_requests','hidden','pending','approve','decline','hide','unhide','report') then return jsonb_build_object('error','invalid_request');end if;
 if jsonb_typeof(args) is distinct from 'object' then return jsonb_build_object('error','invalid_request');end if;
 if op in ('search','my_requests','hidden','pending') then after_id:=(args->>'after')::uuid;end if;
 if op not in ('search','my_requests','hidden') then gid:=(args->>'guildId')::uuid;if gid is null then return jsonb_build_object('error','invalid_request');end if;end if;
 if op not in ('search','detail','visibility','my_requests','hidden','pending') then rid:=(args->>'requestId')::uuid;if rid is null then return jsonb_build_object('error','invalid_request');end if;end if;
 if op in ('approve','decline','withdraw') then jid:=(args->>'joinRequestId')::uuid;if jid is null then return jsonb_build_object('error','invalid_request');end if;end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
 if rid is not null then
  delete from renfo_guilds_private.receipts r where r.actor_id=actor and r.expires_at<=t;
  select * into receipt from renfo_guilds_private.receipts r where r.actor_id=actor and r.request_id=rid;
  if found then if receipt.op='directory_'||op and receipt.args=args then return jsonb_build_object('ok',true,'guildId',gid);else return jsonb_build_object('error','refresh_required');end if;end if;
 end if;
 insert into renfo_guilds_private.directory_quota as q values(actor,1,t+interval '15 minutes') on conflict(actor_id) do update set attempts=case when q.until_at<=t then 1 else least(q.attempts+1,1000) end,until_at=case when q.until_at<=t then t+interval '15 minutes' else q.until_at end returning q.attempts into count_;
 if count_>60 and op not in ('withdraw','hide','unhide','decline','report') and not (op='set_discoverable' and args->'discoverable'='false'::jsonb) then return jsonb_build_object('error','try_later');end if;
 if op='search' then
  query_:=lower(btrim(coalesce(args->>'query','')));if length(query_)>80 or query_ ~ '[[:cntrl:]]' then return jsonb_build_object('error','invalid_request');end if;
  with page as (select gl.id from renfo_guilds_private.guilds gl where gl.discoverable and (after_id is null or gl.id>after_id) and (starts_with(lower(gl.name),query_) or starts_with(lower(gl.tag),query_)) and renfo_guilds_private.directory_visible(gl.id,actor) order by gl.id limit 21)
  select jsonb_build_object('items',coalesce((select jsonb_agg(renfo_guilds_private.directory_card(q.id) order by q.id) from(select id from page order by id limit 20)q),'[]'::jsonb),'hasMore',(select count(*)>20 from page)) into result;
  return result;
 elsif op='hidden' then
  with page as(select gl.id from renfo_guilds_private.directory_hidden h join renfo_guilds_private.guilds gl on gl.id=h.guild_id where h.actor_id=actor and gl.discoverable and gl.tag is not null and renfo_friends_private.account_active(gl.owner_id) and not renfo_guilds_private.blocked(actor,gl.owner_id) and (after_id is null or gl.id>after_id) order by gl.id limit 21)
  select jsonb_build_object('items',coalesce((select jsonb_agg(renfo_guilds_private.directory_card(q.id) order by q.id) from(select id from page order by id limit 20)q),'[]'::jsonb),'hasMore',(select count(*)>20 from page)) into result;
  return result;
 elsif op='my_requests' then
  with page as(select jr.id,jr.guild_id,jr.created_at from renfo_guilds_private.join_requests jr where jr.applicant_id=actor and (after_id is null or jr.id>after_id) and renfo_guilds_private.directory_visible(jr.guild_id,actor) order by jr.id limit 21)
  select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('joinRequestId',q.id,'createdAt',q.created_at,'guild',renfo_guilds_private.directory_card(q.guild_id)) order by q.id) from(select * from page order by id limit 20)q),'[]'::jsonb),'hasMore',(select count(*)>20 from page)) into result;
  return result;
 end if;
 perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
 select * into g from renfo_guilds_private.guilds gl where gl.id=gid;
 if g.id is null then return jsonb_build_object('error','unavailable');end if;
 manage:=exists(select 1 from renfo_guilds_private.members m where m.guild_id=gid and m.user_id=actor and (m.admin or g.owner_id=actor));
 if op in ('visibility','set_discoverable') then
  if g.owner_id is distinct from actor or not manage then return jsonb_build_object('error','unavailable');end if;
  if op='visibility' then return jsonb_build_object('discoverable',g.discoverable);end if;
  if jsonb_typeof(args->'discoverable') is distinct from 'boolean' then return jsonb_build_object('error','invalid_request');end if;
  if (args->>'discoverable')::boolean and g.tag is null then return jsonb_build_object('error','tag_required');end if;
  update renfo_guilds_private.guilds set discoverable=(args->>'discoverable')::boolean where id=gid;
 elsif op='unhide' then
  delete from renfo_guilds_private.directory_hidden h where h.actor_id=actor and h.guild_id=gid;if not found then return jsonb_build_object('error','unavailable');end if;
 elsif op='withdraw' then
  delete from renfo_guilds_private.join_requests r where r.guild_id=gid and r.applicant_id=actor and r.id=jid;if not found then return jsonb_build_object('error','unavailable');end if;
 elsif op in ('pending','approve','decline') then
  if not manage or not g.discoverable or not renfo_friends_private.account_active(g.owner_id) then return jsonb_build_object('error','unavailable');end if;
  if op='pending' then
   with page as(select jr.id,jr.applicant_id,jr.created_at,case when p.username is null or char_length(p.username) not between 1 and 100 or p.username ~ '[[:cntrl:]]' or position('@' in p.username)>0 then 'Renfo member' else p.username end username from renfo_guilds_private.join_requests jr join public.profiles p on p.id=jr.applicant_id where jr.guild_id=gid and (after_id is null or jr.id>after_id) and renfo_friends_private.account_active(jr.applicant_id) and not renfo_guilds_private.blocked(actor,jr.applicant_id) and renfo_guilds_private.directory_visible(gid,jr.applicant_id) order by jr.id limit 21)
   select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('joinRequestId',q.id,'applicantId',q.applicant_id,'username',q.username,'createdAt',q.created_at) order by q.id) from(select * from page order by id limit 20)q),'[]'::jsonb),'hasMore',(select count(*)>20 from page)) into result;
   return result;
  end if;
  select * into j from renfo_guilds_private.join_requests r where r.guild_id=gid and r.id=jid;target:=j.applicant_id;
  if target is null then return jsonb_build_object('error','unavailable');end if;
  -- Ordered pair locks serialize owner/applicant and decision-maker/applicant blocks.
  for pair_key in select distinct hashtextextended(least(a,target)::text||':'||greatest(a,target)::text,4) from unnest(array[actor,g.owner_id]) a order by 1 loop perform pg_advisory_xact_lock(pair_key);end loop;
  select * into j from renfo_guilds_private.join_requests r where r.guild_id=gid and r.id=jid;
  if j.id is null or not renfo_friends_private.account_active(target) or renfo_guilds_private.blocked(actor,target) or not renfo_guilds_private.directory_visible(gid,target) then return jsonb_build_object('error','unavailable');end if;
  if op='approve' then insert into renfo_guilds_private.members(guild_id,user_id) values(gid,target);else delete from renfo_guilds_private.join_requests where id=jid;end if;
 else
  -- Pair lock protects visibility, request and report against a concurrent owner block.
  if g.owner_id is null then return jsonb_build_object('error','unavailable');end if;
  perform pg_advisory_xact_lock(hashtextextended(least(actor,g.owner_id)::text||':'||greatest(actor,g.owner_id)::text,4));
  if not renfo_guilds_private.directory_visible(gid,actor) then return jsonb_build_object('error','unavailable');end if;
  if op='detail' then return jsonb_build_object('guild',renfo_guilds_private.directory_card(gid)||jsonb_build_object('description',g.description),'joinRequestId',(select id from renfo_guilds_private.join_requests r where r.guild_id=gid and r.applicant_id=actor));end if;
  if op='request' then
   if not exists(select 1 from public.profiles p where p.id=actor) then return jsonb_build_object('error','unavailable');end if;
   if exists(select 1 from renfo_guilds_private.join_requests r where r.guild_id=gid and r.applicant_id=actor) then return jsonb_build_object('error','refresh_required');end if;
   if (select count(*) from renfo_guilds_private.join_requests r where r.applicant_id=actor)>=20 or (select count(*) from renfo_guilds_private.join_requests r where r.guild_id=gid)>=100 then return jsonb_build_object('error','limit_reached');end if;
   insert into renfo_guilds_private.join_requests(id,guild_id,applicant_id) values(rid,gid,actor);
  elsif op='hide' then
   if (select count(*) from renfo_guilds_private.directory_hidden h where h.actor_id=actor)>=500 then return jsonb_build_object('error','limit_reached');end if;
   insert into renfo_guilds_private.directory_hidden values(actor,gid) on conflict do nothing;delete from renfo_guilds_private.join_requests r where r.guild_id=gid and r.applicant_id=actor;
  elsif op='report' then
   reason_:=args->>'reason';if coalesce(reason_,'') not in ('harassment','objectionable','spam','other') then return jsonb_build_object('error','invalid_request');end if;
   insert into renfo_guilds_private.quota as q values(actor,1,t+interval '15 minutes') on conflict(actor_id) do update set attempts=case when q.until_at<=t then 1 else least(q.attempts+1,1000) end,until_at=case when q.until_at<=t then t+interval '15 minutes' else q.until_at end returning q.attempts into count_;
   if count_>45 then return jsonb_build_object('error','try_later');end if;
   insert into renfo_guilds_private.reports(id,reporter_id,guild_id,kind,target_id,reason,reported_text) values(rid,actor,gid,'guild',gid,reason_,left(g.name||chr(10)||'Guild tag: '||g.tag||chr(10)||g.description,4000)) on conflict(reporter_id,guild_id,kind,target_id) do update set status='pending',reason=excluded.reason,reported_text=excluded.reported_text,created_at=t,reviewed_at=null,reviewed_by=null where renfo_guilds_private.reports.status<>'pending';
  else return jsonb_build_object('error','invalid_request');end if;
 end if;
 insert into renfo_guilds_private.receipts values(actor,rid,'directory_'||op,args,gid,t+interval '24 hours');return jsonb_build_object('ok',true,'guildId',gid);
exception when invalid_text_representation then return jsonb_build_object('error','invalid_request');when unique_violation then return jsonb_build_object('error','refresh_required');
end;$$;
revoke all on function renfo_guilds_private.reset_directory(),renfo_guilds_private.clear_join_on_membership(),renfo_guilds_private.clear_owner_block_join(),renfo_guilds_private.unlist_moderated_guild(),renfo_guilds_private.directory_visible(uuid,uuid),renfo_guilds_private.directory_card(uuid),public.renfo_guild_directory_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function renfo_guilds_private.reset_directory(),renfo_guilds_private.clear_join_on_membership(),renfo_guilds_private.clear_owner_block_join(),renfo_guilds_private.unlist_moderated_guild(),renfo_guilds_private.directory_visible(uuid,uuid),renfo_guilds_private.directory_card(uuid),public.renfo_guild_directory_command(uuid,text,jsonb) to service_role;
