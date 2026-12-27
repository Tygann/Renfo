-- Expiring private meetups; existing accepted friendships are necessary but never sufficient for location sharing.
-- Private schema, no client grants or Realtime publication. Worker authenticates
-- identity and invokes this restricted, fixed-operation RPC as service_role.
create schema if not exists renfo_meetups_private;
revoke all on schema renfo_meetups_private from public, anon, authenticated;
grant usage on schema renfo_meetups_private to service_role;
create table renfo_meetups_private.groups (
  id uuid primary key, owner uuid not null references renfo_friends_private.pilot_accounts(user_id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  expires_at timestamptz not null
);
create table renfo_meetups_private.members (
  id uuid not null default gen_random_uuid() unique,
  group_id uuid not null references renfo_meetups_private.groups(id) on delete cascade,
  user_id uuid not null references renfo_friends_private.pilot_accounts(user_id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  nearby_revision uuid not null default gen_random_uuid(),
  lease_until timestamptz,
  latitude numeric(6,3), longitude numeric(7,3), sample_until timestamptz, last_sample_at timestamptz,
  primary key(group_id,user_id)
);
create table renfo_meetups_private.invites (
  id uuid primary key default gen_random_uuid(),
  digest text not null unique check (digest ~ '^[0-9a-f]{64}$'),
  invitee uuid not null references renfo_friends_private.pilot_accounts(user_id) on delete cascade,
  group_id uuid not null references renfo_meetups_private.groups(id) on delete cascade,
  expires_at timestamptz not null,
  used_by uuid references renfo_friends_private.pilot_accounts(user_id) on delete cascade,
  unique(group_id,invitee)
);
create table renfo_meetups_private.retired_invites (
  group_id uuid not null references renfo_meetups_private.groups(id) on delete cascade,
  digest text not null, primary key(group_id,digest)
);
create table renfo_meetups_private.join_limits (
  user_id uuid primary key references renfo_friends_private.pilot_accounts(user_id) on delete cascade,
  attempts integer not null, until_at timestamptz not null
);
-- One token each per pair, independent explicit consent. Never an arbitrary
-- recipient address; both IDs must remain current sharing members of this group.
create table renfo_meetups_private.nearby (
  group_id uuid not null references renfo_meetups_private.groups(id) on delete cascade,
  member_id uuid not null references renfo_meetups_private.members(id) on delete cascade,
  peer_id uuid not null references renfo_meetups_private.members(id) on delete cascade,
  token text not null check (char_length(token) between 1 and 8192),
  until_at timestamptz not null,
  primary key(group_id,member_id), check(member_id <> peer_id)
);
alter table renfo_meetups_private.groups enable row level security;
alter table renfo_meetups_private.members enable row level security;
alter table renfo_meetups_private.invites enable row level security;
alter table renfo_meetups_private.join_limits enable row level security;
alter table renfo_meetups_private.retired_invites enable row level security;
alter table renfo_meetups_private.nearby enable row level security;
revoke all on all tables in schema renfo_meetups_private from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema renfo_meetups_private to service_role;

-- Locked accepted edge is the shared authorization gate; a concurrent remove
-- or block commits either before this operation or after its authorized read.
create function renfo_meetups_private.are_friends(a uuid,b uuid) returns boolean
language sql security invoker set search_path='' as $$
  select renfo_friends_private.pilot_active(a) and renfo_friends_private.pilot_active(b) and exists(select 1 from renfo_friends_private.edges e where e.low_id=least(a,b) and e.high_id=greatest(a,b) and e.accepted for key share)
    and not exists(select 1 from renfo_friends_private.blocks x where (x.actor=a and x.target=b) or (x.actor=b and x.target=a));
$$;
revoke all on function renfo_meetups_private.are_friends(uuid,uuid) from public,anon,authenticated;
grant execute on function renfo_meetups_private.are_friends(uuid,uuid) to service_role;
-- Removing an accepted edge immediately removes any owner/invitee membership
-- and kills direct peer tokens. Future reads also recheck friendship and block.
create function renfo_meetups_private.on_friend_revoked() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if old.accepted then
    delete from renfo_meetups_private.nearby n using renfo_meetups_private.members a,renfo_meetups_private.members b
      where n.member_id=a.id and n.peer_id=b.id and ((a.user_id=old.low_id and b.user_id=old.high_id) or (a.user_id=old.high_id and b.user_id=old.low_id));
    insert into renfo_meetups_private.retired_invites select i.group_id,i.digest from renfo_meetups_private.invites i join renfo_meetups_private.groups g on g.id=i.group_id where ((g.owner=old.low_id and i.invitee=old.high_id) or (g.owner=old.high_id and i.invitee=old.low_id)) on conflict do nothing;
    delete from renfo_meetups_private.invites i using renfo_meetups_private.groups g where i.group_id=g.id and ((g.owner=old.low_id and i.invitee=old.high_id) or (g.owner=old.high_id and i.invitee=old.low_id));
    delete from renfo_meetups_private.members m using renfo_meetups_private.groups g where m.group_id=g.id and ((g.owner=old.low_id and m.user_id=old.high_id) or (g.owner=old.high_id and m.user_id=old.low_id));
  end if;
  return old;
end; $$;
revoke all on function renfo_meetups_private.on_friend_revoked() from public,anon,authenticated;
grant execute on function renfo_meetups_private.on_friend_revoked() to service_role;
create trigger revoke_friend_meetup_access after delete on renfo_friends_private.edges for each row execute function renfo_meetups_private.on_friend_revoked();

create function public.renfo_purge_meetups() returns void language plpgsql security invoker
set search_path = '' as $$
begin
  delete from renfo_meetups_private.groups where expires_at <= now();
  delete from renfo_meetups_private.invites where expires_at <= now();
  delete from renfo_meetups_private.join_limits where until_at <= now();
  delete from renfo_meetups_private.nearby where until_at <= now();
  update renfo_meetups_private.members set latitude = null, longitude = null, sample_until = null
    where sample_until <= now();
  update renfo_meetups_private.members set lease_until = null, revision = gen_random_uuid(), nearby_revision=gen_random_uuid(), latitude = null, longitude = null, sample_until = null
    where lease_until <= now();
end; $$;
revoke all on function public.renfo_purge_meetups() from public, anon, authenticated;
grant execute on function public.renfo_purge_meetups() to service_role;

create function public.renfo_meetup_command(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  gid uuid; me renfo_meetups_private.members%rowtype; peer renfo_meetups_private.members%rowtype;
  party renfo_meetups_private.groups%rowtype; invitation renfo_meetups_private.invites%rowtype;
  t timestamptz := now(); attempts integer; result jsonb; invitations jsonb; rev uuid; target uuid;
  lat numeric; lon numeric; age_ms integer;
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor and username is not null) then return jsonb_build_object('error','not_signed_in'); end if;
  if not renfo_friends_private.pilot_active(actor) then return jsonb_build_object('error','pilot_unavailable'); end if;
  -- Serialize per actor creation/join quotas and per group all authorization and
  -- mutations so a revoked member cannot race a new location or token write.
  perform pg_advisory_xact_lock(hashtextextended(actor::text,1));
  if op = 'list' then
    select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'expiresAt',g.expires_at) order by g.expires_at),'[]'::jsonb) into result
    from renfo_meetups_private.groups g join renfo_meetups_private.members m on m.group_id=g.id
      where m.user_id=actor and g.expires_at>t and (g.owner=actor or renfo_meetups_private.are_friends(actor,g.owner));
    select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'groupId',g.id,'name',g.name,'invitedBy',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'expiresAt',i.expires_at) order by i.expires_at),'[]'::jsonb) into invitations
      from renfo_meetups_private.invites i join renfo_meetups_private.groups g on g.id=i.group_id join public.profiles p on p.id=g.owner
      where i.invitee=actor and i.used_by is null and i.expires_at>t and g.expires_at>t and renfo_meetups_private.are_friends(actor,g.owner);
    return jsonb_build_object('groups',result,'invitations',invitations,'serverNow',t);
  end if;
  if op in ('join','invite') then
    -- Bound invite issuance as well as redemption attempts per actor.
    insert into renfo_meetups_private.join_limits values(actor,1,t+interval '10 minutes') on conflict on constraint join_limits_pkey do update
      set attempts=case when join_limits.until_at <= t then 1 else join_limits.attempts+1 end,
          until_at=case when join_limits.until_at <= t then t+interval '10 minutes' else join_limits.until_at end
      returning join_limits.attempts into attempts;
    if attempts>12 then return jsonb_build_object('error','try_later'); end if;
  end if;
  if op='join' then
    select * into invitation from renfo_meetups_private.invites where invitee=actor and (digest=args->>'digest' or id=(args->>'inviteId')::uuid);
    if not found then return jsonb_build_object('error','invite_unavailable'); end if;
    gid:=invitation.group_id;
  else gid:=(args->>'groupId')::uuid;
  end if;
  if gid is null then return jsonb_build_object('error','invalid_request'); end if;
  perform pg_advisory_xact_lock(hashtextextended(gid::text,2));
  if op='create' then
    select * into party from renfo_meetups_private.groups where id=gid;
    if found then
      if party.owner<>actor or party.expires_at<=t then return jsonb_build_object('error','unavailable'); end if;
    else
      if (select count(*) from renfo_meetups_private.groups where owner=actor and expires_at>t)>=3 then return jsonb_build_object('error','limit_reached'); end if;
      insert into renfo_meetups_private.groups values(gid,actor,args->>'name',t+interval '4 hours');
      insert into renfo_meetups_private.members(group_id,user_id) values(gid,actor);
    end if;
  end if;
  select * into party from renfo_meetups_private.groups where id=gid and expires_at>t;
  if not found then return jsonb_build_object('error','unavailable'); end if;
  if op='join' then
    select * into invitation from renfo_meetups_private.invites where invitee=actor and id=invitation.id and group_id=gid and expires_at>t;
    if not renfo_meetups_private.are_friends(actor,party.owner) then return jsonb_build_object('error','invite_unavailable'); end if;
    if not found or (invitation.used_by is not null and invitation.used_by<>actor) then return jsonb_build_object('error','invite_unavailable'); end if;
    if invitation.used_by=actor and not exists(select 1 from renfo_meetups_private.members where group_id=gid and user_id=actor) then return jsonb_build_object('error','invite_unavailable'); end if;
    if not exists(select 1 from renfo_meetups_private.members where group_id=gid and user_id=actor) then
      if (select count(*) from renfo_meetups_private.members where group_id=gid)>=8 then return jsonb_build_object('error','limit_reached'); end if;
      if (select count(*) from renfo_meetups_private.members m join renfo_meetups_private.groups g on g.id=m.group_id where m.user_id=actor and g.expires_at>t)>=8 then return jsonb_build_object('error','limit_reached'); end if;
      insert into renfo_meetups_private.members(group_id,user_id) values(gid,actor);
    end if;
    update renfo_meetups_private.invites set used_by=actor where id=invitation.id;
  end if;
  update renfo_meetups_private.members set latitude=null,longitude=null,sample_until=null where group_id=gid and sample_until<=t;
  delete from renfo_meetups_private.nearby where group_id=gid and until_at<=t;
  select * into me from renfo_meetups_private.members where group_id=gid and user_id=actor;
  if not found or (party.owner<>actor and not renfo_meetups_private.are_friends(actor,party.owner)) then return jsonb_build_object('error','unavailable'); end if;
  if op='invite' then
    target:=(args->>'targetId')::uuid;
    if party.owner<>actor or target=actor or not renfo_meetups_private.are_friends(actor,target) then return jsonb_build_object('error','unavailable'); end if;
    if exists(select 1 from renfo_meetups_private.members where group_id=gid and user_id=target) then return jsonb_build_object('error','already_joined'); end if;
    if exists(select 1 from renfo_meetups_private.retired_invites where group_id=gid and digest=args->>'digest') then return jsonb_build_object('error','invite_unavailable'); end if;
    if not exists(select 1 from renfo_meetups_private.invites where group_id=gid and invitee=target and digest=args->>'digest') then
      insert into renfo_meetups_private.retired_invites select group_id,digest from renfo_meetups_private.invites where group_id=gid and invitee=target on conflict do nothing;
      if (select count(*) from renfo_meetups_private.invites where group_id=gid and expires_at>t and used_by is null)>=7 then return jsonb_build_object('error','limit_reached'); end if;
      insert into renfo_meetups_private.invites(group_id,invitee,digest,expires_at) values(gid,target,args->>'digest',least(party.expires_at,t+interval '10 minutes'))
        on conflict(group_id,invitee) do update set id=gen_random_uuid(),digest=excluded.digest, expires_at=excluded.expires_at, used_by=null;
    end if;
    if not exists(select 1 from renfo_meetups_private.invites where group_id=gid and invitee=target and digest=args->>'digest' and expires_at>t and used_by is null) then return jsonb_build_object('error','invite_unavailable'); end if;
  elsif op='close' or op='leave' then
    if op='close' and party.owner<>actor then return jsonb_build_object('error','unavailable'); end if;
    if party.owner=actor then delete from renfo_meetups_private.groups where id=gid;
    else
      insert into renfo_meetups_private.retired_invites select group_id,digest from renfo_meetups_private.invites where group_id=gid and invitee=actor on conflict do nothing;
      delete from renfo_meetups_private.invites where group_id=gid and invitee=actor;
      delete from renfo_meetups_private.members where id=me.id;
    end if;
    return jsonb_build_object('closed',true);
  elsif op='remove' then
    if party.owner<>actor or (args->>'peerId')::uuid=me.id then return jsonb_build_object('error','unavailable'); end if;
    select * into peer from renfo_meetups_private.members where group_id=gid and id=(args->>'peerId')::uuid;
    insert into renfo_meetups_private.retired_invites select group_id,digest from renfo_meetups_private.invites where group_id=gid and invitee=peer.user_id on conflict do nothing;
    delete from renfo_meetups_private.invites where group_id=gid and invitee=peer.user_id;
    delete from renfo_meetups_private.members where group_id=gid and id=peer.id;
  elsif op='stop' then
    update renfo_meetups_private.members set nearby_revision=gen_random_uuid() where id in (select peer_id from renfo_meetups_private.nearby where member_id=me.id union select member_id from renfo_meetups_private.nearby where peer_id=me.id);
    update renfo_meetups_private.members set lease_until=null,revision=gen_random_uuid(),nearby_revision=gen_random_uuid(),latitude=null,longitude=null,sample_until=null,last_sample_at=null where id=me.id returning * into me;
    delete from renfo_meetups_private.nearby where member_id=me.id or peer_id=me.id;
  elsif op='start' then
    rev:=(args->>'revision')::uuid;
    if rev is distinct from me.revision then return jsonb_build_object('error','refresh_required'); end if;
    update renfo_meetups_private.members set lease_until=least(party.expires_at,t+interval '35 seconds'),revision=gen_random_uuid(),nearby_revision=gen_random_uuid(),latitude=null,longitude=null,sample_until=null,last_sample_at=null where id=me.id returning * into me;
    delete from renfo_meetups_private.nearby where member_id=me.id or peer_id=me.id;
  elsif op='location' then
    if (args->>'revision')::uuid is distinct from me.revision or me.lease_until is null or me.lease_until<=t then return jsonb_build_object('error','sharing_unavailable'); end if;
    lat:=(args->>'latitude')::numeric; lon:=(args->>'longitude')::numeric; age_ms:=(args->>'ageMs')::integer;
    if lat is null or lon is null or age_ms is null or age_ms not between 0 and 10000 or lat not between -90 and 90 or lon not between -180 and 180 then return jsonb_build_object('error','invalid_request'); end if;
    if me.last_sample_at is null or me.last_sample_at<=t-interval '2 seconds' then
      update renfo_meetups_private.members set latitude=round(lat,3),longitude=round(lon,3),sample_until=least(party.expires_at,t+interval '20 seconds'-age_ms*interval '1 millisecond'),lease_until=least(party.expires_at,t+interval '35 seconds'),last_sample_at=t where id=me.id returning * into me;
    end if;
  elsif op='nearby_stop' then
    update renfo_meetups_private.members set nearby_revision=gen_random_uuid() where id=me.id or id in (select peer_id from renfo_meetups_private.nearby where member_id=me.id union select member_id from renfo_meetups_private.nearby where peer_id=me.id);
    delete from renfo_meetups_private.nearby where member_id=me.id or peer_id=me.id;
    return jsonb_build_object('stopped',true);
  elsif op in ('nearby_start','nearby_state') then
    target:=(args->>'peerId')::uuid;
    select * into peer from renfo_meetups_private.members where group_id=gid and id=target and id<>me.id;
    if not found or not renfo_meetups_private.are_friends(actor,peer.user_id) or me.sample_until is null or me.sample_until<=t or peer.sample_until is null or peer.sample_until<=t or me.lease_until is null or me.lease_until<=t or peer.lease_until is null or peer.lease_until<=t or (args->>'revision')::uuid is distinct from me.revision or (args->>'nearbyRevision')::uuid is distinct from me.nearby_revision then return jsonb_build_object('error','sharing_unavailable'); end if;
    if op='nearby_start' then
      insert into renfo_meetups_private.nearby values(gid,me.id,target,args->>'token',least(party.expires_at,t+interval '35 seconds')) on conflict(group_id,member_id) do update set peer_id=excluded.peer_id,token=excluded.token,until_at=excluded.until_at;
    end if;
    if not exists(select 1 from renfo_meetups_private.nearby where group_id=gid and member_id=me.id and peer_id=target and until_at>t) then return jsonb_build_object('error','sharing_unavailable'); end if;
    update renfo_meetups_private.nearby set until_at=least(party.expires_at,t+interval '35 seconds') where group_id=gid and member_id=me.id and peer_id=target;
    select jsonb_build_object('token',token,'expiresAt',least(until_at,peer.lease_until,me.lease_until,peer.sample_until,me.sample_until,party.expires_at),'serverNow',t) into result from renfo_meetups_private.nearby where group_id=gid and member_id=target and peer_id=me.id and until_at>t;
    return coalesce(result,jsonb_build_object('token',null,'serverNow',t));
  elsif op not in ('create','join','state') then return jsonb_build_object('error','invalid_request');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'alias',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'avatar_url','/api/avatars/'||p.id::text,'sharing',coalesce(m.lease_until>t and m.sample_until>t,false),
    'location',case when m.id<>me.id and me.lease_until>t and me.sample_until>t and m.lease_until>t and m.sample_until>t then jsonb_build_object('latitude',m.latitude,'longitude',m.longitude,'expiresAt',least(m.sample_until,m.lease_until,me.sample_until,me.lease_until,party.expires_at)) else null end) order by p.username,m.id),'[]'::jsonb) into result
    from renfo_meetups_private.members m join public.profiles p on p.id=m.user_id where m.group_id=gid and (m.user_id=actor or renfo_meetups_private.are_friends(actor,m.user_id)) and (m.user_id=party.owner or renfo_meetups_private.are_friends(party.owner,m.user_id));
  return jsonb_build_object('id',gid,'name',party.name,'expiresAt',party.expires_at,'isOwner',party.owner=actor,'memberId',me.id,'revision',me.revision,'nearbyRevision',me.nearby_revision,'leaseUntil',case when me.lease_until>t then me.lease_until else null end,'members',result,'serverNow',t);
end; $$;
revoke all on function public.renfo_meetup_command(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.renfo_meetup_command(uuid,text,jsonb) to service_role;
