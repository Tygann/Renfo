-- Additive independent Guild emblems. NULL pair means legacy dynamic mapping;
-- no backfill, public identity, membership, tag, or visibility change. The new
-- RPC is a fail-closed feature boundary for explicit writes while old clients
-- and rollback Workers keep the existing identity RPC and receipt semantics.
create function renfo_guilds_private.valid_emblem(color_ text,shape_ text) returns boolean
language sql immutable security invoker set search_path='' as $$
 select coalesce(color_ collate "C" in ('forest','gold','russet','crimson','indigo','amber','ocean','slate') and shape_ collate "C" in ('shield','circle','hexagon'),false)
$$;
revoke all on function renfo_guilds_private.valid_emblem(text,text) from public,anon,authenticated;
grant execute on function renfo_guilds_private.valid_emblem(text,text) to service_role;
alter table renfo_guilds_private.guilds add column emblem_color text;
alter table renfo_guilds_private.guilds add column emblem_shape text;
alter table renfo_guilds_private.guilds add constraint guild_emblem_pair check(
 (emblem_color is null and emblem_shape is null) or renfo_guilds_private.valid_emblem(emblem_color,emblem_shape)
);
create function renfo_guilds_private.emblem_fields(crest_ text,color_ text,shape_ text) returns jsonb
language sql immutable security invoker set search_path='' as $$
 select jsonb_build_object('emblemColor',coalesce(color_,case crest_ when 'oak' then 'forest' when 'crown' then 'gold' when 'stag' then 'russet' when 'rose' then 'crimson' when 'moon' then 'indigo' when 'sun' then 'amber' end),'emblemShape',coalesce(shape_,'shield'))
$$;
revoke all on function renfo_guilds_private.emblem_fields(text,text,text) from public,anon,authenticated;
grant execute on function renfo_guilds_private.emblem_fields(text,text,text) to service_role;

-- Project only into the existing authorized member/detail and opted-in friend
-- badge surfaces. No invitation, search, People, map, or new public projection.
create or replace function public.renfo_guild_badges(actor uuid, targets uuid[]) returns jsonb
language sql security invoker set search_path='' stable as $$
 select case when renfo_friends_private.account_active(actor) and cardinality(targets)<=500 then
 coalesce((select jsonb_object_agg(p.user_id,jsonb_build_object('tag',g.tag,'crest',g.crest)||renfo_guilds_private.emblem_fields(g.crest,g.emblem_color,g.emblem_shape))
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
create or replace function public.renfo_guild_identity_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare gid uuid; expected_gid uuid; rid uuid; old_receipt renfo_guilds_private.receipts%rowtype;
 g renfo_guilds_private.guilds%rowtype; pref renfo_guilds_private.primary_guilds%rowtype;
 result jsonb; enriched jsonb; tag_ text; crest_ text; color_ text; shape_ text; attempts int; digest_ jsonb; err_constraint text;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 -- Optional explicit pair is only valid on the existing identity-create/edit
 -- commands. Old calls omit it; existing overrides are never reset by them.
 if (args ? 'emblemColor') or (args ? 'emblemShape') then
  if coalesce(op,'') not in ('create','set_identity') or not(args ? 'tag')
   or jsonb_typeof(args->'emblemColor') is distinct from 'string'
   or jsonb_typeof(args->'emblemShape') is distinct from 'string'
   or not renfo_guilds_private.valid_emblem(args->>'emblemColor',args->>'emblemShape') then
   return jsonb_build_object('error','invalid_request');
  end if;
  color_:=args->>'emblemColor';shape_:=args->>'emblemShape';
 end if;
 if op='own_badge' then return jsonb_build_object('badge',public.renfo_guild_badges(actor,array[actor])->actor::text);end if;
 if op in ('list','detail') then
  result:=public.renfo_guild_command(actor,op,args);
  if result ? 'error' then return result;end if;
  select * into pref from renfo_guilds_private.primary_guilds p where p.user_id=actor;
  if op='list' then
   select coalesce(jsonb_agg(x.value||jsonb_build_object('tag',gl.tag,'crest',gl.crest)||renfo_guilds_private.emblem_fields(gl.crest,gl.emblem_color,gl.emblem_shape) order by x.ordinality),'[]'::jsonb) into enriched
    from jsonb_array_elements(result->'guilds') with ordinality x(value,ordinality)
    join renfo_guilds_private.guilds gl on gl.id=(x.value->>'id')::uuid
    join renfo_guilds_private.members mm on mm.guild_id=gl.id and mm.user_id=actor;
   return jsonb_set(result,'{guilds}',enriched)||jsonb_build_object('primaryGuildId',pref.guild_id,'badgeVisible',coalesce(pref.visible,false));
  end if;
  gid:=(args->>'guildId')::uuid;
  select gl.* into g from renfo_guilds_private.guilds gl join renfo_guilds_private.members mm on mm.guild_id=gl.id and mm.user_id=actor where gl.id=gid;
  if not found then return jsonb_build_object('error','unavailable');end if;
  return jsonb_set(result,'{guild}',(result->'guild')||jsonb_build_object('tag',g.tag,'crest',g.crest,'tagChangedAt',g.tag_changed_at)||renfo_guilds_private.emblem_fields(g.crest,g.emblem_color,g.emblem_shape))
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
  update renfo_guilds_private.guilds set tag=tag_,crest=crest_,emblem_color=color_,emblem_shape=shape_,tag_changed_at=now() where id=gid;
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
  update renfo_guilds_private.guilds gl set tag=tag_,crest=crest_,emblem_color=coalesce(color_,gl.emblem_color),emblem_shape=coalesce(shape_,gl.emblem_shape),tag_changed_at=case when gl.tag is distinct from tag_ then now() else gl.tag_changed_at end where gl.id=gid;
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

-- New Worker uses this service-only command exclusively for explicit emblem
-- aliases. An old database lacks this RPC, so cannot falsely acknowledge a save.
create function public.renfo_guild_emblem_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if coalesce(op,'') not in ('create','set_identity') or not(args ? 'tag')
  or jsonb_typeof(args->'emblemColor') is distinct from 'string'
  or jsonb_typeof(args->'emblemShape') is distinct from 'string'
  or not renfo_guilds_private.valid_emblem(args->>'emblemColor',args->>'emblemShape') then
  return jsonb_build_object('error','invalid_request');
 end if;
 return public.renfo_guild_identity_command(actor,op,args);
end;$$;
revoke all on function public.renfo_guild_emblem_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_emblem_command(uuid,text,jsonb) to service_role;
