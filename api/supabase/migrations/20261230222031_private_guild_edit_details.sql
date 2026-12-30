-- A focused Guild editor may submit metadata and identity together. Do not
-- compose the existing mutation RPCs: their JSON errors are not exceptions,
-- and two writes/receipts could leave a partially saved editor. One command,
-- one lock order, one quota, one receipt, one row update. No schema/backfill
-- or change to old RPCs, tag rules, role, membership, consent or visibility.
create function public.renfo_guild_edit_details(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 gid uuid; rid uuid; g renfo_guilds_private.guilds%rowtype;
 m renfo_guilds_private.members%rowtype; receipt_ renfo_guilds_private.receipts%rowtype;
 name_ text; description_ text; expected_name text; expected_description text;
 identity_ jsonb; effective_ jsonb; tag_ text; crest_ text; color_ text; shape_ text;
 expected_tag text; visual_changed boolean:=false; has_identity boolean:=false;
 digest_ jsonb; attempts int; t timestamptz:=now(); err_constraint text;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if op is distinct from 'edit_guild_details' or jsonb_typeof(args) is distinct from 'object' then return jsonb_build_object('error','invalid_request');end if;
 if args-ARRAY['guildId','requestId','name','description','expectedName','expectedDescription','identity']<>'{}'::jsonb
  or jsonb_typeof(args->'guildId') is distinct from 'string' or jsonb_typeof(args->'requestId') is distinct from 'string'
  or jsonb_typeof(args->'name') is distinct from 'string' or jsonb_typeof(args->'description') is distinct from 'string'
  or jsonb_typeof(args->'expectedName') is distinct from 'string' or jsonb_typeof(args->'expectedDescription') is distinct from 'string' then
  return jsonb_build_object('error','invalid_request');
 end if;
 gid:=(args->>'guildId')::uuid;rid:=(args->>'requestId')::uuid;
 name_:=trim(args->>'name');description_:=trim(args->>'description');
 expected_name:=args->>'expectedName';expected_description:=args->>'expectedDescription';
 if gid is null or rid is null or char_length(name_) not between 1 and 80 or name_ ~ '[[:cntrl:]]'
  or char_length(description_)>500 or description_ ~ '[[:cntrl:]]'
  or char_length(expected_name) not between 1 and 80 or expected_name ~ '[[:cntrl:]]'
  or char_length(expected_description)>500 or expected_description ~ '[[:cntrl:]]' then return jsonb_build_object('error','invalid_request');end if;
 args:=args||jsonb_build_object('name',name_,'description',description_);
 has_identity:=args ? 'identity';
 if has_identity then
  identity_:=args->'identity';
  if jsonb_typeof(identity_) is distinct from 'object' then return jsonb_build_object('error','invalid_request');end if;
  if identity_-ARRAY['tag','crest','emblemColor','emblemShape','expectedTag','expectedCrest','expectedEmblemColor','expectedEmblemShape']<>'{}'::jsonb
   or jsonb_typeof(identity_->'tag') is distinct from 'string'
   or jsonb_typeof(identity_->'crest') is distinct from 'string'
   or jsonb_typeof(identity_->'emblemColor') is distinct from 'string'
   or jsonb_typeof(identity_->'emblemShape') is distinct from 'string'
   or not(identity_ ? 'expectedTag') then return jsonb_build_object('error','invalid_request');end if;
  tag_:=upper((identity_->>'tag') collate "C");crest_:=identity_->>'crest';color_:=identity_->>'emblemColor';shape_:=identity_->>'emblemShape';
  if (identity_->>'tag') collate "C" !~ '^[A-Za-z][A-Za-z0-9]{2,5}$' or (identity_->>'tag') collate "C" ~ '[^A-Za-z0-9]'
   or not renfo_guilds_private.valid_tag(tag_) or not renfo_guilds_private.safe_content(tag_) then return jsonb_build_object('error','invalid_tag');end if;
  if crest_ collate "C" not in ('oak','crown','stag','rose','moon','sun') or not renfo_guilds_private.valid_emblem(color_,shape_) then return jsonb_build_object('error','invalid_request');end if;
  if jsonb_typeof(identity_->'expectedTag')='null' then
   if identity_ ?| ARRAY['expectedCrest','expectedEmblemColor','expectedEmblemShape'] then return jsonb_build_object('error','invalid_request');end if;
  else
   expected_tag:=identity_->>'expectedTag';
   if jsonb_typeof(identity_->'expectedTag') is distinct from 'string' or not renfo_guilds_private.valid_tag(expected_tag)
    or jsonb_typeof(identity_->'expectedCrest') is distinct from 'string'
    or (identity_->>'expectedCrest') collate "C" not in ('oak','crown','stag','rose','moon','sun')
    or jsonb_typeof(identity_->'expectedEmblemColor') is distinct from 'string'
    or jsonb_typeof(identity_->'expectedEmblemShape') is distinct from 'string'
    or not renfo_guilds_private.valid_emblem(identity_->>'expectedEmblemColor',identity_->>'expectedEmblemShape') then return jsonb_build_object('error','invalid_request');end if;
  end if;
  identity_:=identity_||jsonb_build_object('tag',tag_);args:=jsonb_set(args,'{identity}',identity_);
 end if;
 -- Match the established actor/guild/tag advisory lock order, quota window and
 -- 24-hour receipt expiry. Replay only an already committed exact payload;
 -- changed payload with a reused ID never mutates any data.
 perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
 delete from renfo_guilds_private.receipts r where r.actor_id=actor and r.expires_at<=t;
 digest_:=jsonb_build_object('digest',encode(sha256(convert_to(args::text,'UTF8')),'hex'));
 select * into receipt_ from renfo_guilds_private.receipts r where r.actor_id=actor and r.request_id=rid;
 if found then
  if receipt_.op<>op or receipt_.args<>digest_ then return jsonb_build_object('error','refresh_required');end if;
  return jsonb_build_object('ok',true,'guildId',receipt_.guild_id);
 end if;
 insert into renfo_guilds_private.quota as q values(actor,1,t+interval '15 minutes')
  on conflict(actor_id) do update set attempts=case when q.until_at<=t then 1 else least(q.attempts+1,1000) end,until_at=case when q.until_at<=t then t+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
 if attempts>30 then return jsonb_build_object('error','try_later');end if;
 perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
 select * into g from renfo_guilds_private.guilds gl where gl.id=gid;
 select * into m from renfo_guilds_private.members mm where mm.guild_id=gid and mm.user_id=actor;
 if g.id is null or m.user_id is null or (g.owner_id is distinct from actor and not m.admin) or (has_identity and g.owner_id is distinct from actor) then return jsonb_build_object('error','unavailable');end if;
 if not renfo_guilds_private.safe_content(name_) or not renfo_guilds_private.safe_content(description_) then return jsonb_build_object('error','content_rejected');end if;
 if g.name is distinct from expected_name or g.description is distinct from expected_description then return jsonb_build_object('error','refresh_required');end if;
 if has_identity then
  if g.tag is distinct from expected_tag then return jsonb_build_object('error','refresh_required');end if;
  effective_:=renfo_guilds_private.emblem_fields(g.crest,g.emblem_color,g.emblem_shape);
  if g.tag is not null and (g.crest is distinct from (identity_->>'expectedCrest') or (effective_->>'emblemColor') is distinct from (identity_->>'expectedEmblemColor') or (effective_->>'emblemShape') is distinct from (identity_->>'expectedEmblemShape')) then return jsonb_build_object('error','refresh_required');end if;
  if g.tag is distinct from tag_ then
   if g.tag_changed_at>t-interval '24 hours' then return jsonb_build_object('error','tag_rename_wait');end if;
   perform pg_advisory_xact_lock(hashtextextended(tag_,33));
   if exists(select 1 from renfo_guilds_private.guilds gl where gl.tag=tag_ and gl.id<>gid) then return jsonb_build_object('error','tag_unavailable');end if;
  end if;
  -- A metadata or tag-only save never converts an existing legacy visual
  -- fallback into an explicit override. Claiming an unclaimed tag may set it.
  visual_changed:=g.tag is null or g.crest is distinct from crest_ or (effective_->>'emblemColor') is distinct from color_ or (effective_->>'emblemShape') is distinct from shape_;
 end if;
 update renfo_guilds_private.guilds gl set
  name=name_,description=description_,
  tag=case when has_identity then tag_ else gl.tag end,
  crest=case when visual_changed then crest_ else gl.crest end,
  emblem_color=case when visual_changed then color_ else gl.emblem_color end,
  emblem_shape=case when visual_changed then shape_ else gl.emblem_shape end,
  tag_changed_at=case when has_identity and gl.tag is distinct from tag_ then t else gl.tag_changed_at end
 where gl.id=gid;
 insert into renfo_guilds_private.receipts values(actor,rid,op,digest_,gid,t+interval '24 hours');
 return jsonb_build_object('ok',true,'guildId',gid);
exception when unique_violation then
 get stacked diagnostics err_constraint=constraint_name;
 if err_constraint='guild_identity_tag_unique' then return jsonb_build_object('error','tag_unavailable');end if;
 return jsonb_build_object('error','refresh_required');
when invalid_text_representation then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_guild_edit_details(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_edit_details(uuid,text,jsonb) to service_role;
