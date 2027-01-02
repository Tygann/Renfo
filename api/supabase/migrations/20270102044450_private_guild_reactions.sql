-- Private member reactions. Existing feed command stays authoritative for
-- paging, block checks and membership. Only the authenticated Worker calls
-- this adjunct RPC; old clients can ignore the optional reaction summary.
alter table renfo_guilds_private.posts add constraint guild_posts_id_guild_unique unique(id,guild_id);
create table renfo_guilds_private.post_reactions (
  post_id uuid not null, guild_id uuid not null, user_id uuid not null,
  reaction text not null check(reaction in ('like','love','cheer')),
  primary key(post_id,user_id),
  foreign key(post_id,guild_id) references renfo_guilds_private.posts(id,guild_id) on delete cascade,
  foreign key(guild_id,user_id) references renfo_guilds_private.members(guild_id,user_id) on delete cascade
);
create index guild_post_reactions_member on renfo_guilds_private.post_reactions(guild_id,user_id);
alter table renfo_guilds_private.post_reactions enable row level security;
revoke all on renfo_guilds_private.post_reactions from public,anon,authenticated;
grant select,insert,update,delete on renfo_guilds_private.post_reactions to service_role;

create function public.renfo_guild_feed_reactions(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare gid uuid; iid uuid; rid uuid; reaction_ text; result jsonb; enriched jsonb;
  receipt renfo_guilds_private.receipts%rowtype; attempts integer;
begin
  if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in'); end if;
  if op not in ('list','react') then return jsonb_build_object('error','invalid_request'); end if;
  gid:=(args->>'guildId')::uuid;
  if gid is null then return jsonb_build_object('error','invalid_request'); end if;
  if op='list' then
    -- The underlying read acquires the guild's shared transaction lock and
    -- excludes unauthorized, removed and blocked post authors.
    result:=public.renfo_guild_feed_command(actor,'list',args);
    if result ? 'error' then return result; end if;
    select coalesce(jsonb_agg(case when item->>'kind'='post' then
      item||jsonb_build_object('reactions',(
        select jsonb_build_object(
          'like',count(*) filter(where r.reaction='like'),
          'love',count(*) filter(where r.reaction='love'),
          'cheer',count(*) filter(where r.reaction='cheer'),
          'mine',max(r.reaction) filter(where r.user_id=actor))
        from renfo_guilds_private.post_reactions r
        where r.post_id=(item->>'id')::uuid and r.guild_id=gid
          and renfo_friends_private.account_active(r.user_id)
          and not renfo_guilds_private.blocked(actor,r.user_id)
      )) else item end order by ordinal),'[]'::jsonb) into enriched
      from jsonb_array_elements(result->'items') with ordinality x(item,ordinal);
    return jsonb_build_object('items',enriched);
  end if;
  iid:=(args->>'itemId')::uuid;rid:=(args->>'requestId')::uuid;reaction_:=args->>'reaction';
  if iid is null or rid is null or reaction_ is null or reaction_ not in ('like','love','cheer','none') then
    return jsonb_build_object('error','invalid_request');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
  perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
  if not exists(select 1 from renfo_guilds_private.members m where m.guild_id=gid and m.user_id=actor)
    or not exists(select 1 from renfo_guilds_private.posts p where p.id=iid and p.guild_id=gid and p.kind='post'
      and not renfo_guilds_private.blocked(actor,p.author_id)) then
    return jsonb_build_object('error','unavailable');
  end if;
  delete from renfo_guilds_private.receipts r where r.actor_id=actor and r.expires_at<=now();
  select * into receipt from renfo_guilds_private.receipts r where r.actor_id=actor and r.request_id=rid;
  if found then
    if receipt.op<>'feed:react' or receipt.args<>jsonb_build_object('digest',encode(sha256(convert_to(args::text,'UTF8')),'hex')) then
      return jsonb_build_object('error','refresh_required');
    end if;
    return jsonb_build_object('ok',true,'id',iid);
  end if;
  insert into renfo_guilds_private.quota as q values(actor,1,now()+interval '15 minutes')
    on conflict(actor_id) do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,
    until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
  if attempts>30 and reaction_<>'none' then return jsonb_build_object('error','try_later'); end if;
  if reaction_='none' then
    delete from renfo_guilds_private.post_reactions r where r.post_id=iid and r.user_id=actor;
  else
    insert into renfo_guilds_private.post_reactions(post_id,guild_id,user_id,reaction) values(iid,gid,actor,reaction_)
      on conflict(post_id,user_id) do update set reaction=excluded.reaction;
  end if;
  insert into renfo_guilds_private.receipts(actor_id,request_id,op,args,guild_id,expires_at)
    values(actor,rid,'feed:react',jsonb_build_object('digest',encode(sha256(convert_to(args::text,'UTF8')),'hex')),gid,now()+interval '24 hours');
  return jsonb_build_object('ok',true,'id',iid);
exception when invalid_text_representation or numeric_value_out_of_range then
  return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_guild_feed_reactions(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_feed_reactions(uuid,text,jsonb) to service_role;
