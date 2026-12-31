begin;
set local lock_timeout = '5s';
-- Titles are cosmetic, nullable and stored only on the existing membership.
-- Deletion/rejoin deletes the title naturally; no role or badge changes.
create function renfo_guilds_private.trim_member_title(value text) returns text
language sql immutable security invoker set search_path='' as $$
 select nullif(btrim(value,U&'\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\202F\205F\3000'),'')
$$;
create function renfo_guilds_private.valid_member_title(value text) returns boolean
language sql immutable security invoker set search_path='' as $$
 select value is null or (
   char_length(value) between 1 and 24
   and (value is not distinct from renfo_guilds_private.trim_member_title(value))
   -- Disallow C0/C1, Unicode separators and formatting controls, including
   -- bidirectional overrides and zero-width format characters.
   and value collate "C" !~ U&'[\0001-\001F\007F-\009F\00AD\0600-\0605\061C\06DD\070F\0890-\0891\08E2\180E\200B-\200F\2028-\202E\2060-\2064\2066-\206F\FEFF\FFF9-\FFFB\+0110BD\+0110CD\+013430-\+01343F\+01BCA0-\+01BCA3\+01D173-\+01D17A\+0E0001\+0E0020-\+0E007F]'
   and renfo_guilds_private.safe_content(value)
 )
$$;
revoke all on function renfo_guilds_private.trim_member_title(text),renfo_guilds_private.valid_member_title(text) from public,anon,authenticated;
grant execute on function renfo_guilds_private.trim_member_title(text),renfo_guilds_private.valid_member_title(text) to service_role;
alter table renfo_guilds_private.members add column title text
 constraint guild_member_title_valid check(renfo_guilds_private.valid_member_title(title));

-- Only the authenticated Worker calls this service-role invoker RPC. The
-- legacy detail command provides its existing membership, privacy, blocking
-- and pagination checks under the guild lock; enrich ONLY those returned IDs.
create function public.renfo_guild_member_titles(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare gid uuid; rid uuid; target uuid; title_ text; expected_ text;
 g renfo_guilds_private.guilds%rowtype; member_ renfo_guilds_private.members%rowtype;
 receipt_ renfo_guilds_private.receipts%rowtype; digest_ jsonb; result jsonb; enriched jsonb;
 attempts int; t timestamptz:=now();
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if jsonb_typeof(args) is distinct from 'object' or op not in ('detail','set_member_title') or op is null
  or jsonb_typeof(args->'guildId') is distinct from 'string' then return jsonb_build_object('error','invalid_request');end if;
 gid:=(args->>'guildId')::uuid;
 if gid is null then return jsonb_build_object('error','invalid_request');end if;
 if op='detail' then
  if args-ARRAY['guildId','after']<>'{}'::jsonb or (args ? 'after' and jsonb_typeof(args->'after') is distinct from 'string') then return jsonb_build_object('error','invalid_request');end if;
  result:=public.renfo_guild_identity_command(actor,op,args);
  if result ? 'error' then return result;end if;
  select coalesce(jsonb_agg(item.value || case when m.title is null then '{}'::jsonb else jsonb_build_object('title',m.title) end order by item.ordinality),'[]'::jsonb)
   into enriched from jsonb_array_elements(result->'members') with ordinality item(value,ordinality)
   join renfo_guilds_private.members m on m.guild_id=gid and m.user_id=(item.value->>'id')::uuid;
  return jsonb_set(result,'{members}',enriched);
 end if;
 if args-ARRAY['guildId','requestId','targetId','title','expectedTitle']<>'{}'::jsonb
  or jsonb_typeof(args->'requestId') is distinct from 'string' or jsonb_typeof(args->'targetId') is distinct from 'string'
  or not(args ? 'title') or jsonb_typeof(args->'title') not in ('string','null')
  or not(args ? 'expectedTitle') or jsonb_typeof(args->'expectedTitle') not in ('string','null') then
  return jsonb_build_object('error','invalid_request');
 end if;
 rid:=(args->>'requestId')::uuid;target:=(args->>'targetId')::uuid;
 title_:=renfo_guilds_private.trim_member_title(args->>'title');expected_:=args->>'expectedTitle';
 if rid is null or target is null then return jsonb_build_object('error','invalid_request');end if;
 -- Validate before accepting a canonical clear; trailing controls must not
 -- be converted to empty. The trim helper only removes Unicode spaces.
 if not renfo_guilds_private.safe_content(coalesce(title_,'')) then return jsonb_build_object('error','content_rejected');end if;
 if not renfo_guilds_private.valid_member_title(title_) or not renfo_guilds_private.valid_member_title(expected_) then return jsonb_build_object('error','invalid_request');end if;
 args:=args||jsonb_build_object('title',title_);
 -- Match the established actor then guild advisory locks, shared abuse
 -- quota, request-ID conflict behavior and 24-hour receipt lifetime.
 perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
 delete from renfo_guilds_private.receipts r where r.actor_id=actor and r.expires_at<=t;
 select * into receipt_ from renfo_guilds_private.receipts r where r.actor_id=actor and r.request_id=rid;
 digest_:=jsonb_build_object('digest',encode(sha256(convert_to(args::text,'UTF8')),'hex'));
 if receipt_.request_id is null then
  insert into renfo_guilds_private.quota as q values(actor,1,t+interval '15 minutes')
   on conflict(actor_id) do update set attempts=case when q.until_at<=t then 1 else least(q.attempts+1,1000) end,until_at=case when q.until_at<=t then t+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
  if attempts>30 then return jsonb_build_object('error','try_later');end if;
 end if;
 perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
 select * into g from renfo_guilds_private.guilds gl where gl.id=gid;
 select * into member_ from renfo_guilds_private.members m where m.guild_id=gid and m.user_id=target;
 -- Recheck actual owner and current membership before even replaying a
 -- receipt. A blocked or removed member cannot be mutated or disclosed.
 if g.id is null or g.owner_id is distinct from actor or member_.user_id is null
  or not exists(select 1 from renfo_guilds_private.members m where m.guild_id=gid and m.user_id=actor)
  or renfo_guilds_private.blocked(actor,target) then return jsonb_build_object('error','unavailable');end if;
 if receipt_.request_id is not null then
  if receipt_.op<>op or receipt_.args<>digest_ then return jsonb_build_object('error','refresh_required');end if;
  return jsonb_build_object('ok',true,'guildId',receipt_.guild_id);
 end if;
 if member_.title is distinct from expected_ then return jsonb_build_object('error','refresh_required');end if;
 update renfo_guilds_private.members m set title=title_ where m.guild_id=gid and m.user_id=target;
 insert into renfo_guilds_private.receipts values(actor,rid,op,digest_,gid,t+interval '24 hours');
 return jsonb_build_object('ok',true,'guildId',gid);
exception when invalid_text_representation then return jsonb_build_object('error','invalid_request');
 when unique_violation then return jsonb_build_object('error','refresh_required');
end;$$;
revoke all on function public.renfo_guild_member_titles(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_member_titles(uuid,text,jsonb) to service_role;
commit;
