-- Persistent guilds are private, consent-based groups, independent of Parties
-- and location. Only the authenticated Worker may call the command RPC.
create schema renfo_guilds_private;
revoke all on schema renfo_guilds_private from public, anon, authenticated;
grant usage on schema renfo_guilds_private to service_role;
create table renfo_guilds_private.guilds (
  id uuid primary key, owner_id uuid references auth.users(id) on delete set null,
  name text not null check(char_length(name) between 1 and 80),
  description text not null default '' check(char_length(description)<=500),
  created_at timestamptz not null default now()
);
create table renfo_guilds_private.members (
  guild_id uuid not null references renfo_guilds_private.guilds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  admin boolean not null default false, joined_at timestamptz not null default now(),
  primary key(guild_id,user_id)
);
create index guild_members_user on renfo_guilds_private.members(user_id,guild_id);
create table renfo_guilds_private.invites (
  guild_id uuid not null references renfo_guilds_private.guilds(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null, primary key(guild_id,target_id)
);
create index guild_invites_target on renfo_guilds_private.invites(target_id,expires_at);
create index guild_invites_expiry on renfo_guilds_private.invites(expires_at);
create table renfo_guilds_private.links (
  token_hash text primary key, guild_id uuid not null references renfo_guilds_private.guilds(id) on delete cascade,
  issuer_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null, consumed boolean not null default false
);
create index guild_links_guild on renfo_guilds_private.links(guild_id,expires_at);
create index guild_links_expiry on renfo_guilds_private.links(expires_at);
create table renfo_guilds_private.receipts (
  actor_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null, op text not null, args jsonb not null,
  guild_id uuid not null, expires_at timestamptz not null,
  primary key(actor_id,request_id)
);
create table renfo_guilds_private.quota (
  actor_id uuid primary key references auth.users(id) on delete cascade,
  attempts int not null, until_at timestamptz not null
);
create index guild_receipts_expiry on renfo_guilds_private.receipts(expires_at);
create index guild_quota_expiry on renfo_guilds_private.quota(until_at);
alter table renfo_guilds_private.guilds enable row level security;
alter table renfo_guilds_private.members enable row level security;
alter table renfo_guilds_private.invites enable row level security;
alter table renfo_guilds_private.links enable row level security;
alter table renfo_guilds_private.receipts enable row level security;
alter table renfo_guilds_private.quota enable row level security;
revoke all on all tables in schema renfo_guilds_private from public,anon,authenticated;
grant select,insert,update,delete on all tables in schema renfo_guilds_private to service_role;

create function renfo_guilds_private.blocked(a uuid,b uuid) returns boolean
language sql security invoker set search_path='' stable as $$
  select exists(select 1 from renfo_friends_private.blocks x where (x.actor=a and x.target=b) or (x.actor=b and x.target=a))
$$;
revoke all on function renfo_guilds_private.blocked(uuid,uuid) from public,anon,authenticated;
grant execute on function renfo_guilds_private.blocked(uuid,uuid) to service_role;
create function public.renfo_guild_command(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
<<cmd>>
declare gid uuid; target uuid; rid uuid; g renfo_guilds_private.guilds%rowtype;
  m renfo_guilds_private.members%rowtype; r renfo_guilds_private.receipts%rowtype;
  i renfo_guilds_private.invites%rowtype; result jsonb; inv jsonb; t timestamptz:=now();
  link_row renfo_guilds_private.links%rowtype; token_hash_value text; manage boolean; own boolean; name_value text; description_value text; attempts int; has_more boolean;
begin
  if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in'); end if;
  if op not in ('list','detail','create','edit','invite','accept','decline','cancel_invite','leave','resign','block_member','remove','promote','demote','transfer','claim','create_link','preview_link','accept_link','revoke_link') then return jsonb_build_object('error','invalid_request'); end if;
  if op='list' then
    -- Cursor pages are deterministic by guild id; invitations remain bounded
    -- by their anti-spam quota, not a hidden membership limit.
    with page as (
      select gl.*,case when gl.owner_id=actor then 'owner' when mm.admin then 'admin' else 'member' end role
      from renfo_guilds_private.members mm join renfo_guilds_private.guilds gl on gl.id=mm.guild_id
      where mm.user_id=actor and (not(args ? 'after') or gl.id>(args->>'after')::uuid)
      order by gl.id limit 21
    )
    select coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'name',q.name,'description',q.description,'role',q.role) order by q.id)
      from (select * from page order by id limit 20) q),'[]'::jsonb), (select count(*)>20 from page) into result,has_more;
    select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'name',q.name,'description',q.description,'expiresAt',q.expires_at) order by q.name,q.id),'[]'::jsonb) into inv
      from (select gl.*,ii.expires_at from renfo_guilds_private.invites ii join renfo_guilds_private.guilds gl on gl.id=ii.guild_id
      where ii.target_id=actor and ii.expires_at>t and not renfo_guilds_private.blocked(actor,ii.sender_id)
      and not exists(select 1 from renfo_guilds_private.members mm where mm.guild_id=gl.id and mm.user_id=actor)
      and exists(select 1 from renfo_guilds_private.members issuer where issuer.guild_id=gl.id and issuer.user_id=ii.sender_id and (issuer.admin or gl.owner_id=issuer.user_id))
      order by gl.name,gl.id limit 20) q;
    return jsonb_build_object('guilds',result,'invites',inv,'hasMoreGuilds',has_more);
  end if;
  if op in ('create_link','preview_link','accept_link','revoke_link') then
    if coalesce(args->>'token','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then return jsonb_build_object('error','invalid_request'); end if;
    token_hash_value:=encode(sha256(convert_to(((args->>'token')::uuid)::text,'UTF8')),'hex');
    -- Never persist the bearer token in command receipts.
    args:=(args-'token')||jsonb_build_object('tokenHash',token_hash_value);
    if op='preview_link' then
      perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
      insert into renfo_guilds_private.quota as q values(actor,1,t+interval '15 minutes') on conflict(actor_id) do update set attempts=case when q.until_at<=t then 1 else least(q.attempts+1,1000) end,until_at=case when q.until_at<=t then t+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
      if attempts>30 then return jsonb_build_object('error','try_later'); end if;
      select * into link_row from renfo_guilds_private.links l where l.token_hash=token_hash_value and not l.consumed and l.expires_at>t;
      if link_row.guild_id is null then return jsonb_build_object('error','unavailable'); end if;
      perform pg_advisory_xact_lock(hashtextextended(link_row.guild_id::text,32));
      select * into link_row from renfo_guilds_private.links l where l.token_hash=token_hash_value and not l.consumed and l.expires_at>t;
      if link_row.guild_id is null or renfo_guilds_private.blocked(actor,link_row.issuer_id) then return jsonb_build_object('error','unavailable'); end if;
      select * into g from renfo_guilds_private.guilds gl where gl.id=link_row.guild_id;
      if not exists(select 1 from renfo_guilds_private.members mm where mm.guild_id=g.id and mm.user_id=link_row.issuer_id and (mm.admin or g.owner_id=mm.user_id)) then return jsonb_build_object('error','unavailable'); end if;
      return jsonb_build_object('invite',jsonb_build_object('id',g.id,'name',g.name,'description',g.description,'expiresAt',link_row.expires_at));
    end if;
  end if;
  gid:=case when op='create'  then (args->>'requestId')::uuid else (args->>'guildId')::uuid end;
  if gid is null then return jsonb_build_object('error','invalid_request'); end if;
  if op<>'detail' then
    rid:=(args->>'requestId')::uuid;
    if rid is null then return jsonb_build_object('error','invalid_request'); end if;
    -- Actor lock serializes abuse quotas and receipts; guild lock serializes
    -- invitation acceptance, membership mutations, and role/owner changes.
    perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
    delete from renfo_guilds_private.receipts x where x.actor_id=actor and x.expires_at<=t;
    select * into r from renfo_guilds_private.receipts x where x.actor_id=actor and x.request_id=rid;
    if found then
      if r.op<>op or r.args<>args then return jsonb_build_object('error','refresh_required'); end if;
      return jsonb_build_object('ok',true,'guildId',r.guild_id);
    end if;
    insert into renfo_guilds_private.quota as q values(actor,1,t+interval '15 minutes') on conflict(actor_id) do update set attempts=case when q.until_at<=t then 1 else least(q.attempts+1,1000) end,until_at=case when q.until_at<=t then t+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
    if attempts>30 and op not in ('leave','resign','decline','cancel_invite','remove','revoke_link','block_member') then return jsonb_build_object('error','try_later'); end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
  select * into g from renfo_guilds_private.guilds gl where gl.id=gid;
  select * into m from renfo_guilds_private.members mm where mm.guild_id=gid and mm.user_id=actor;
  own:=coalesce(g.owner_id=actor,false); manage:=own or coalesce(m.admin,false);
  if op='detail' then
    if m.user_id is null then return jsonb_build_object('error','unavailable'); end if;
    with page as (
      select p.id,case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end username,
        case when p.id=g.owner_id then 'owner' when mm.admin then 'admin' else 'member' end role
      from renfo_guilds_private.members mm join public.profiles p on p.id=mm.user_id
      where mm.guild_id=gid and not renfo_guilds_private.blocked(actor,p.id) and (not(args ? 'after') or p.id>(args->>'after')::uuid)
      order by p.id limit 51
    )
    select coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'username',q.username,'role',q.role) order by q.id)
      from (select * from page order by id limit 50) q),'[]'::jsonb),(select count(*)>50 from page) into result,has_more;
    select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'username',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'expiresAt',ii.expires_at) order by p.id),'[]'::jsonb) into inv
      from renfo_guilds_private.invites ii join public.profiles p on p.id=ii.target_id where manage and ii.guild_id=gid and ii.expires_at>t and not renfo_guilds_private.blocked(actor,p.id);
    return jsonb_build_object('guild',jsonb_build_object('id',g.id,'name',g.name,'description',g.description,'role',case when own then 'owner' when manage then 'admin' else 'member' end),'members',result,'hasMoreMembers',has_more,'pendingInvites',inv,'canClaim',g.owner_id is null and (m.admin or not exists(select 1 from renfo_guilds_private.members mm where mm.guild_id=gid and mm.admin)));
  end if;
  if op in ('create','edit') then
    name_value:=trim(args->>'name');description_value:=coalesce(trim(args->>'description'),'');
    if name_value is null or char_length(name_value) not between 1 and 80 or name_value ~ '[[:cntrl:]]' or char_length(description_value)>500 or description_value ~ '[[:cntrl:]]' then return jsonb_build_object('error','invalid_request'); end if;
    if not renfo_guilds_private.safe_content(name_value) or not renfo_guilds_private.safe_content(description_value) then return jsonb_build_object('error','content_rejected'); end if;
  end if;
  if op='create' then
    if g.id is not null then return jsonb_build_object('error','refresh_required'); end if;
    -- Limit spam creation, not how many communities a member may join.
    if (select count(*) from renfo_guilds_private.receipts rr where rr.actor_id=actor and rr.op='create' and rr.expires_at>t)>=5 then return jsonb_build_object('error','try_later'); end if;
    insert into renfo_guilds_private.guilds(id,owner_id,name,description) values(gid,actor,name_value,description_value);
    insert into renfo_guilds_private.members(guild_id,user_id) values(gid,actor);
  elsif g.id is null then return jsonb_build_object('error','unavailable');
  elsif op='accept_link' then
    select * into link_row from renfo_guilds_private.links l where l.token_hash=token_hash_value and l.guild_id=gid and not l.consumed and l.expires_at>t;
    if link_row.guild_id is null then return jsonb_build_object('error','unavailable'); end if;
    perform pg_advisory_xact_lock(hashtextextended(least(actor,link_row.issuer_id)::text||':'||greatest(actor,link_row.issuer_id)::text,4));
    if renfo_guilds_private.blocked(actor,link_row.issuer_id) or not exists(select 1 from renfo_guilds_private.members mm where mm.guild_id=gid and mm.user_id=link_row.issuer_id and (mm.admin or g.owner_id=mm.user_id)) then return jsonb_build_object('error','unavailable'); end if;
    if m.user_id is null then
      insert into renfo_guilds_private.members(guild_id,user_id) values(gid,actor);
    end if;
    update renfo_guilds_private.links l set consumed=true where l.token_hash=token_hash_value;
    delete from renfo_guilds_private.invites ii where ii.guild_id=gid and ii.target_id=actor;
  elsif op in ('accept','decline') then
    select * into i from renfo_guilds_private.invites ii where ii.guild_id=gid and ii.target_id=actor and ii.expires_at>t;
    if i.target_id is null then return jsonb_build_object('error','unavailable'); end if;
    if op='accept' then
      perform pg_advisory_xact_lock(hashtextextended(least(actor,i.sender_id)::text||':'||greatest(actor,i.sender_id)::text,4));
      if renfo_guilds_private.blocked(actor,i.sender_id) or not exists(select 1 from renfo_guilds_private.members issuer where issuer.guild_id=gid and issuer.user_id=i.sender_id and (issuer.admin or g.owner_id=issuer.user_id)) then return jsonb_build_object('error','unavailable'); end if;
      if m.user_id is null then
          insert into renfo_guilds_private.members(guild_id,user_id) values(gid,actor);
      end if;
    end if;
    delete from renfo_guilds_private.invites ii where ii.guild_id=gid and ii.target_id=actor;
  elsif m.user_id is null then return jsonb_build_object('error','unavailable');
  elsif op in ('leave','resign') then
    if own and op='leave' then return jsonb_build_object('error','ownership_required'); end if;
    if op='resign' and not own then return jsonb_build_object('error','unavailable'); end if;
    if own then update renfo_guilds_private.guilds gl set owner_id=null where gl.id=gid; end if;
    delete from renfo_guilds_private.members mm where mm.guild_id=gid and mm.user_id=actor;
    delete from renfo_guilds_private.invites ii where ii.guild_id=gid and ii.sender_id=actor;
    delete from renfo_guilds_private.links ll where ll.guild_id=gid and ll.issuer_id=actor;
    delete from renfo_guilds_private.guilds gl where gl.id=gid and gl.owner_id is null
      and not exists(select 1 from renfo_guilds_private.members mm where mm.guild_id=gl.id);
  elsif op='claim' then
    if g.owner_id is not null or (not m.admin and exists(select 1 from renfo_guilds_private.members mm where mm.guild_id=gid and mm.admin)) then return jsonb_build_object('error','unavailable'); end if;
    update renfo_guilds_private.guilds gl set owner_id=actor where gl.id=gid;
  elsif op='block_member' then
    target:=(args->>'targetId')::uuid;
    if target is null or target=actor or not exists(select 1 from renfo_guilds_private.members mm where mm.guild_id=gid and mm.user_id=target) then return jsonb_build_object('error','unavailable'); end if;
    if not renfo_friends_private.account_active(target) then return jsonb_build_object('error','unavailable'); end if;
    -- Guild membership is verified by the service-only command. Unlike a
    -- public stranger lookup, this known target need not have a searchable
    -- username. Use the existing block/edge storage and exact social locks;
    -- deleting the friendship invokes the existing consent revocation triggers.
    perform pg_advisory_xact_lock(hashtextextended(actor::text,3));
    perform pg_advisory_xact_lock(hashtextextended(least(actor,target)::text||':'||greatest(actor,target)::text,4));
    if exists(select 1 from renfo_friends_private.blocks bb where bb.actor=cmd.target and bb.target=renfo_guild_command.actor) then return jsonb_build_object('error','unavailable'); end if;
    if not exists(select 1 from renfo_friends_private.edges ee where ee.low_id=least(actor,target) and ee.high_id=greatest(actor,target))
      and (select count(*) from renfo_friends_private.blocks bb where bb.actor=renfo_guild_command.actor)>=500
      and not exists(select 1 from renfo_friends_private.blocks bb where bb.actor=renfo_guild_command.actor and bb.target=cmd.target) then return jsonb_build_object('error','limit_reached'); end if;
    insert into renfo_friends_private.blocks values(actor,target) on conflict do nothing;
    delete from renfo_friends_private.edges ee where ee.low_id=least(actor,target) and ee.high_id=greatest(actor,target);
  elsif not manage then return jsonb_build_object('error','unavailable');
  elsif op='create_link' then
    delete from renfo_guilds_private.links l where l.guild_id=gid and l.expires_at<=t;
    if (select count(*) from renfo_guilds_private.links l where l.guild_id=gid and not l.consumed)>=10 then return jsonb_build_object('error','limit_reached'); end if;
    if exists(select 1 from renfo_guilds_private.links l where l.token_hash=token_hash_value) then return jsonb_build_object('error','refresh_required'); end if;
    insert into renfo_guilds_private.links(token_hash,guild_id,issuer_id,expires_at) values(token_hash_value,gid,actor,t+interval '24 hours');
  elsif op='revoke_link' then
    update renfo_guilds_private.links l set consumed=true where l.guild_id=gid and l.token_hash=token_hash_value;
  elsif op='edit' then
    update renfo_guilds_private.guilds gl set name=name_value,description=description_value where gl.id=gid;
  else
    target:=(args->>'targetId')::uuid;
    if target is null or target=actor then return jsonb_build_object('error','invalid_request'); end if;
    if op='invite' then
      perform pg_advisory_xact_lock(hashtextextended(target::text,33));
      perform pg_advisory_xact_lock(hashtextextended(least(actor,target)::text||':'||greatest(actor,target)::text,4));
      if not renfo_friends_private.account_active(target) or renfo_guilds_private.blocked(actor,target) or not exists(select 1 from renfo_friends_private.edges e where e.low_id=least(actor,target) and e.high_id=greatest(actor,target) and e.accepted) or exists(select 1 from renfo_guilds_private.members mm where mm.guild_id=gid and mm.user_id=target) then return jsonb_build_object('error','unavailable'); end if;
      delete from renfo_guilds_private.invites ii where ii.guild_id=gid and ii.expires_at<=t;
      if (select count(*) from renfo_guilds_private.invites ii where ii.guild_id=gid)>=100 or (select count(*) from renfo_guilds_private.invites ii where ii.target_id=target and ii.expires_at>t)>=20 then return jsonb_build_object('error','limit_reached'); end if;
      insert into renfo_guilds_private.invites values(gid,target,actor,t+interval '7 days') on conflict do nothing;
    elsif op='cancel_invite' then
      delete from renfo_guilds_private.invites ii where ii.guild_id=gid and ii.target_id=target;
    else
      if target=g.owner_id or not exists(select 1 from renfo_guilds_private.members mm where mm.guild_id=gid and mm.user_id=target) then return jsonb_build_object('error','unavailable'); end if;
      if op='remove' then
        if not own and exists(select 1 from renfo_guilds_private.members mm where mm.guild_id=gid and mm.user_id=target and mm.admin) then return jsonb_build_object('error','unavailable'); end if;
        delete from renfo_guilds_private.members mm where mm.guild_id=gid and mm.user_id=target;
        delete from renfo_guilds_private.invites ii where ii.guild_id=gid and ii.sender_id=target;
        delete from renfo_guilds_private.links ll where ll.guild_id=gid and ll.issuer_id=target;
      elsif not own or renfo_guilds_private.blocked(actor,target) then return jsonb_build_object('error','unavailable');
      elsif op in ('promote','demote') then
        update renfo_guilds_private.members mm set admin=(op='promote') where mm.guild_id=gid and mm.user_id=target;
        if op='demote' then
          delete from renfo_guilds_private.invites ii where ii.guild_id=gid and ii.sender_id=target;
          delete from renfo_guilds_private.links ll where ll.guild_id=gid and ll.issuer_id=target;
        end if;
      elsif op='transfer' then
        update renfo_guilds_private.guilds gl set owner_id=target where gl.id=gid;
        if not m.admin then
          delete from renfo_guilds_private.invites ii where ii.guild_id=gid and ii.sender_id=actor;
          delete from renfo_guilds_private.links ll where ll.guild_id=gid and ll.issuer_id=actor;
        end if;
      else return jsonb_build_object('error','invalid_request'); end if;
    end if;
  end if;
  insert into renfo_guilds_private.receipts values(actor,rid,op,args,gid,t+interval '24 hours');
  return jsonb_build_object('ok',true,'guildId',gid);
exception when invalid_text_representation then return jsonb_build_object('error','invalid_request');
end; $$;
revoke all on function public.renfo_guild_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_command(uuid,text,jsonb) to service_role;

-- Keep existing hourly cleanup call and marker unchanged: add expiry-only
-- deletion to its existing transaction, with indexed bounded schema data.
create or replace function public.renfo_purge_friend_receipts() returns void
language plpgsql security invoker set search_path='' as $$
begin
  delete from renfo_friends_private.receipts where expires_at<=now();
  delete from renfo_friends_private.quota where until_at<=now();
  delete from renfo_guilds_private.receipts where expires_at<=now();
  delete from renfo_guilds_private.quota where until_at<=now();
  delete from renfo_guilds_private.invites where expires_at<=now();
  delete from renfo_guilds_private.links where expires_at<=now();
  -- Moderation follows this migration. The conditional preserves cleanup
  -- if the existing scheduled job runs between the two migrations.
  if to_regprocedure('renfo_guilds_private.purge_report_snapshots()') is not null then
    perform renfo_guilds_private.purge_report_snapshots();
  end if;
  -- A deleted account cascades the membership and nulls ownership. Empty
  -- communities have no remaining users; retain all surviving communities.
  delete from renfo_guilds_private.guilds g where g.owner_id is null
    and not exists(select 1 from renfo_guilds_private.members m where m.guild_id=g.id);
end; $$;
revoke all on function public.renfo_purge_friend_receipts() from public,anon,authenticated;
grant execute on function public.renfo_purge_friend_receipts() to service_role;
