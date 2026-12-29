-- General authenticated social availability. Keep historical pilot records/helper
-- inert; the prior pilot gate is no longer evaluated by any social RPC.
-- Run the already-authorized old expiry semantics once under the former FKs so
-- stale expired pilot friendships, grants, invites and tokens cannot reappear.
select public.renfo_purge_friend_receipts();

-- Narrow read-only proof of account existence/nonanonymous status; no auth
-- mutation, email or credentials permission is added. Existing Worker auth
-- independently verifies the bearer token and nonanonymous user.
grant usage on schema auth to service_role;
grant select (id,is_anonymous) on auth.users to service_role;
create function renfo_friends_private.account_active(a uuid) returns boolean
language sql security invoker set search_path='' as $$
  select exists(select 1 from auth.users u where u.id=a and u.is_anonymous is false)
$$;
revoke all on function renfo_friends_private.account_active(uuid) from public,anon,authenticated;
grant execute on function renfo_friends_private.account_active(uuid) to service_role;


-- Preserve direct account-deletion cascades. Every existing pilot ID was
-- already constrained to auth.users; all new accounts work with no enrollment.


alter table renfo_friends_private.edges
  drop constraint edges_low_id_fkey,
  add constraint edges_low_id_fkey foreign key (low_id) references auth.users(id) on delete cascade,
  drop constraint edges_high_id_fkey,
  add constraint edges_high_id_fkey foreign key (high_id) references auth.users(id) on delete cascade;


alter table renfo_friends_private.blocks
  drop constraint blocks_actor_fkey,
  add constraint blocks_actor_fkey foreign key (actor) references auth.users(id) on delete cascade,
  drop constraint blocks_target_fkey,
  add constraint blocks_target_fkey foreign key (target) references auth.users(id) on delete cascade;


alter table renfo_friends_private.quota
  drop constraint quota_actor_fkey,
  add constraint quota_actor_fkey foreign key (actor) references auth.users(id) on delete cascade;


alter table renfo_friends_private.receipts
  drop constraint receipts_actor_fkey,
  add constraint receipts_actor_fkey foreign key (actor) references auth.users(id) on delete cascade,
  drop constraint receipts_target_fkey,
  add constraint receipts_target_fkey foreign key (target) references auth.users(id) on delete cascade;


alter table renfo_meetups_private.groups
  drop constraint groups_owner_fkey,
  add constraint groups_owner_fkey foreign key (owner) references auth.users(id) on delete cascade;


alter table renfo_meetups_private.members
  drop constraint members_user_id_fkey,
  add constraint members_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;


alter table renfo_meetups_private.invites
  drop constraint invites_invitee_fkey,
  add constraint invites_invitee_fkey foreign key (invitee) references auth.users(id) on delete cascade,
  drop constraint invites_used_by_fkey,
  add constraint invites_used_by_fkey foreign key (used_by) references auth.users(id) on delete cascade;


alter table renfo_meetups_private.join_limits
  drop constraint join_limits_user_id_fkey,
  add constraint join_limits_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;


-- Never purge pilot enrollment again; normal account deletion is the FK boundary.


create or replace function public.renfo_purge_friend_receipts() returns void language plpgsql security invoker set search_path='' as $$
begin
  delete from renfo_friends_private.receipts where expires_at<=now();
  delete from renfo_friends_private.quota where until_at<=now();
end; $$;

create or replace function public.renfo_friend_command(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
<<cmd>>
declare
  target uuid; low_id uuid; high_id uuid; edge renfo_friends_private.edges%rowtype;
  prior renfo_friends_private.receipts%rowtype; mutation_id uuid; kind text; attempts integer;
  result jsonb; blocked jsonb; candidate jsonb; t timestamptz:=now();
begin
  if actor is null then return jsonb_build_object('error','not_signed_in'); end if;
  if op='availability' then return jsonb_build_object('enabled',renfo_friends_private.account_active(actor)); end if;
  if not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in'); end if;
  if op not in ('list','lookup','request','accept','decline','cancel','remove','block','unblock') then return jsonb_build_object('error','invalid_request'); end if;
  -- One actor serializes its quota and receipts; a second sorted-pair lock
  -- serializes conflicting requests / accept / block from either account.
  perform pg_advisory_xact_lock(hashtextextended(actor::text,3));
  if op<>'list' then
    if op in ('lookup','request') or (op='block' and args ? 'username') then
      select id into target from public.profiles where lower(trim(username))=lower(trim(args->>'username')) and id<>actor and renfo_friends_private.account_active(id);
    else target:=(args->>'targetId')::uuid; end if;
    kind:=case when op='lookup' then 'lookup' else 'mutation' end;
    if op<>'lookup' then
      mutation_id:=(args->>'requestId')::uuid;
      if mutation_id is null then return jsonb_build_object('error','invalid_request'); end if;
      select * into prior from renfo_friends_private.receipts r where r.actor=renfo_friend_command.actor and r.id=mutation_id and r.expires_at>t;
      if found then
        if prior.op<>op or prior.target is distinct from target then return jsonb_build_object('error','refresh_required'); end if;
        op:='list'; -- retry returns current state, never replays a revoked request
      end if;
    end if;
    if op<>'list' then
      insert into renfo_friends_private.quota as q values(actor,kind,1,t+interval '15 minutes') on conflict on constraint quota_pkey do update set
        attempts=case when q.until_at<=t then 1 else q.attempts+1 end,
        until_at=case when q.until_at<=t then t+interval '15 minutes' else q.until_at end
        returning q.attempts into attempts;
      if attempts>20 and op not in ('remove','block','unblock','decline','cancel') then return jsonb_build_object('error','try_later'); end if;
      if target is null or target=actor or not renfo_friends_private.account_active(target) or not exists(select 1 from public.profiles where id=target) then return jsonb_build_object('error','unavailable'); end if;
      if op in ('request','block') and args ? 'username' and (args->>'targetId')::uuid is distinct from target then return jsonb_build_object('error','refresh_required'); end if;
      low_id:=least(actor,target); high_id:=greatest(actor,target);
      perform pg_advisory_xact_lock(hashtextextended(low_id::text||':'||high_id::text,4));
      if op not in ('block','unblock','remove','decline','cancel') and exists(select 1 from renfo_friends_private.blocks b where (b.actor=renfo_friend_command.actor and b.target=cmd.target) or (b.actor=cmd.target and b.target=renfo_friend_command.actor)) then return jsonb_build_object('error','unavailable'); end if;
      select * into edge from renfo_friends_private.edges e where e.low_id=cmd.low_id and e.high_id=cmd.high_id;
      if op='lookup' then
        select jsonb_build_object('id',p.id,'username',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'status',case when edge.accepted then 'friend' when edge.requester=actor then 'outgoing' when edge.requester=target then 'incoming' else 'none' end) into candidate from public.profiles p where p.id=target;
        return jsonb_build_object('candidate',candidate);
      elsif op='request' then
        if edge.low_id is null then
          if (select count(*) from renfo_friends_private.edges e where (e.low_id=actor or e.high_id=actor))>=100 or (select count(*) from renfo_friends_private.edges e where (e.low_id=target or e.high_id=target))>=100 then return jsonb_build_object('error','limit_reached'); end if;
          insert into renfo_friends_private.edges values(low_id,high_id,actor,false);
        end if;
      elsif op='accept' then
        if edge.low_id is null or (edge.requester=actor and not edge.accepted) then return jsonb_build_object('error','unavailable'); end if;
        update renfo_friends_private.edges e set accepted=true where e.low_id=cmd.low_id and e.high_id=cmd.high_id;
      elsif op='decline' then
        delete from renfo_friends_private.edges e where e.low_id=cmd.low_id and e.high_id=cmd.high_id and not e.accepted and e.requester=target;
      elsif op='cancel' then
        delete from renfo_friends_private.edges e where e.low_id=cmd.low_id and e.high_id=cmd.high_id and not e.accepted and e.requester=actor;
      elsif op='remove' then
        delete from renfo_friends_private.edges e where e.low_id=cmd.low_id and e.high_id=cmd.high_id and e.accepted;
      elsif op='block' then
        if not (args ? 'username') and edge.low_id is null and not exists(select 1 from renfo_friends_private.blocks b where b.actor=renfo_friend_command.actor and b.target=cmd.target) then return jsonb_build_object('error','unavailable'); end if;
        if edge.low_id is null and attempts>20 then return jsonb_build_object('error','try_later'); end if;
        if exists(select 1 from renfo_friends_private.blocks b where b.actor=cmd.target and b.target=renfo_friend_command.actor) then return jsonb_build_object('error','unavailable'); end if;
        if edge.low_id is null and (select count(*) from renfo_friends_private.blocks b where b.actor=renfo_friend_command.actor)>=500 and not exists(select 1 from renfo_friends_private.blocks b where b.actor=renfo_friend_command.actor and b.target=cmd.target) then return jsonb_build_object('error','limit_reached'); end if;
        insert into renfo_friends_private.blocks values(actor,target) on conflict do nothing;
        delete from renfo_friends_private.edges e where e.low_id=cmd.low_id and e.high_id=cmd.high_id;
      elsif op='unblock' then
        delete from renfo_friends_private.blocks b where b.actor=renfo_friend_command.actor and b.target=cmd.target;
      end if;
      insert into renfo_friends_private.receipts values(actor,mutation_id,op,target,t+interval '24 hours') on conflict do nothing;
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'username',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'status',case when e.accepted then 'friend' when e.requester=actor then 'outgoing' else 'incoming' end) order by lower(p.username),p.id),'[]'::jsonb) into result
    from renfo_friends_private.edges e join public.profiles p on p.id=case when e.low_id=actor then e.high_id else e.low_id end
    where (e.low_id=actor or e.high_id=actor) and renfo_friends_private.account_active(p.id) and not exists(select 1 from renfo_friends_private.blocks b where (b.actor=renfo_friend_command.actor and b.target=p.id) or (b.target=renfo_friend_command.actor and b.actor=p.id));
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'username',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'status','blocked') order by lower(p.username),p.id),'[]'::jsonb) into blocked
    from renfo_friends_private.blocks b join public.profiles p on p.id=b.target where b.actor=renfo_friend_command.actor and renfo_friends_private.account_active(p.id);
  return jsonb_build_object('people',result,'blocked',blocked);
end; $$;

create or replace function renfo_meetups_private.are_friends(a uuid,b uuid) returns boolean
language sql security invoker set search_path='' as $$
  select renfo_friends_private.account_active(a) and renfo_friends_private.account_active(b) and exists(select 1 from renfo_friends_private.edges e where e.low_id=least(a,b) and e.high_id=greatest(a,b) and e.accepted for key share)
    and not exists(select 1 from renfo_friends_private.blocks x where (x.actor=a and x.target=b) or (x.actor=b and x.target=a));
$$;

create or replace function public.renfo_meetup_command(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  gid uuid; me renfo_meetups_private.members%rowtype; peer renfo_meetups_private.members%rowtype;
  party renfo_meetups_private.groups%rowtype; invitation renfo_meetups_private.invites%rowtype;
  t timestamptz := now(); attempts integer; result jsonb; invitations jsonb; rev uuid; target uuid;
  lat numeric; lon numeric; age_ms integer;
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor and username is not null) then return jsonb_build_object('error','not_signed_in'); end if;
  if not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in'); end if;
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

create or replace function public.renfo_people_grant_command(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  target uuid; own renfo_people_private.grants%rowtype; t timestamptz;
  lat numeric; lon numeric; age_ms integer; response jsonb;
begin
  if actor is null then return jsonb_build_object('error','not_signed_in'); end if;
  if op='availability' then return jsonb_build_object('enabled',renfo_friends_private.account_active(actor)); end if;
  if not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in'); end if;
  if op not in ('state','start','location','stop','stop_all') then return jsonb_build_object('error','invalid_request'); end if;
  -- One writer per actor; sorted pair lock matches Friends mutations. The
  -- accepted edge is locked by are_friends through commit; FKs serialize account deletion.
  perform pg_advisory_xact_lock(hashtextextended(actor::text,5));
  if op in ('start','location','stop') then
    target:=(args->>'targetId')::uuid;
    if target is null or target=actor then return jsonb_build_object('error','invalid_request'); end if;
    perform pg_advisory_xact_lock(hashtextextended(least(actor,target)::text||':'||greatest(actor,target)::text,4));
    if not renfo_meetups_private.are_friends(actor,target) then return jsonb_build_object('error','unavailable'); end if;
  end if;
  t:=clock_timestamp();
  if not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in'); end if;
  if target is not null and not renfo_friends_private.account_active(target) then return jsonb_build_object('error','unavailable'); end if;
  -- Expiry disarms/rotates so a delayed start cannot renew an expired grant.
  update renfo_people_private.grants set grant_until=null,lease_until=null,revision=gen_random_uuid(),
    latitude=null,longitude=null,sample_until=null,last_sample_at=null
    where sharer=actor and (grant_until<=t or lease_until<=t);
  update renfo_people_private.grants set latitude=null,longitude=null,sample_until=null
    where sharer=actor and sample_until<=t;
  if op in ('start','location','stop') then
    select * into own from renfo_people_private.grants where sharer=actor and recipient=target;
    if not found then return jsonb_build_object('error','unavailable'); end if;
    if op='start' then
      if (args->>'revision')::uuid is distinct from own.revision then return jsonb_build_object('error','refresh_required'); end if;
      if own.grant_until is not null or own.lease_until is not null then return jsonb_build_object('error','already_sharing'); end if;
      update renfo_people_private.grants set revision=gen_random_uuid(),grant_until=t+interval '4 hours',
        lease_until=t+interval '35 seconds',latitude=null,longitude=null,sample_until=null,last_sample_at=null
        where sharer=actor and recipient=target;
    elsif op='location' then
      if (args->>'revision')::uuid is distinct from own.revision or own.grant_until is null or own.grant_until<=t or own.lease_until is null or own.lease_until<=t then return jsonb_build_object('error','sharing_unavailable'); end if;
      lat:=(args->>'latitude')::numeric; lon:=(args->>'longitude')::numeric; age_ms:=(args->>'ageMs')::integer;
      if lat is null or lon is null or age_ms is null or age_ms not between 0 and 10000 or lat not between -90 and 90 or lon not between -180 and 180 or lat<>round(lat,3) or lon<>round(lon,3) then return jsonb_build_object('error','invalid_request'); end if;
      -- Duplicate rapid submissions cannot extend the lease or freshness.
      if own.last_sample_at is null or own.last_sample_at<=t-interval '2 seconds' then
        update renfo_people_private.grants set latitude=lat,longitude=lon,
          sample_until=least(own.grant_until,t+interval '20 seconds'-age_ms*interval '1 millisecond'),
          lease_until=least(own.grant_until,t+interval '35 seconds'),last_sample_at=t
          where sharer=actor and recipient=target;
      end if;
    else
      update renfo_people_private.grants set revision=gen_random_uuid(),grant_until=null,lease_until=null,
        latitude=null,longitude=null,sample_until=null,last_sample_at=null
        where sharer=actor and recipient=target;
    end if;
  elsif op='stop_all' then
    update renfo_people_private.grants set revision=gen_random_uuid(),grant_until=null,lease_until=null,
      latitude=null,longitude=null,sample_until=null,last_sample_at=null where sharer=actor;
  end if;
  t:=clock_timestamp();
  -- Only accepted, current nonanonymous, unblocked friends may appear. The
  -- incoming grant is independent from any caller grant or party membership.
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id, 'alias',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,
    'avatar_url','/api/avatars/'||p.id::text,
    'revision',outgoing.revision,
    'leaseUntil',case when outgoing.lease_until>t and outgoing.grant_until>t then outgoing.lease_until else null end,
    'grantUntil',case when outgoing.lease_until>t and outgoing.grant_until>t then outgoing.grant_until else null end,
    'sharing',coalesce(incoming.grant_until>t and incoming.lease_until>t and incoming.sample_until>t and incoming.latitude is not null and incoming.longitude is not null,false),
    'location',case when incoming.grant_until>t and incoming.lease_until>t and incoming.sample_until>t and incoming.latitude is not null and incoming.longitude is not null then
      jsonb_build_object('latitude',incoming.latitude,'longitude',incoming.longitude,'expiresAt',least(incoming.grant_until,incoming.lease_until,incoming.sample_until)) else null end
    ) order by lower(p.username),p.id),'[]'::jsonb) into response
  from renfo_people_private.grants outgoing
  join renfo_people_private.grants incoming on incoming.sharer=outgoing.recipient and incoming.recipient=outgoing.sharer
  join public.profiles p on p.id=outgoing.recipient
  where outgoing.sharer=actor and renfo_meetups_private.are_friends(actor,p.id);
  return jsonb_build_object('members',response,'serverNow',t);
end; $$;

create or replace function public.renfo_meetup_preview(actor uuid,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare invitation renfo_meetups_private.invites%rowtype;
  party renfo_meetups_private.groups%rowtype; t timestamptz; people jsonb;
begin
  if actor is null then return jsonb_build_object('error','not_signed_in'); end if;
  if not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in'); end if;
  if (args ? 'digest') = (args ? 'inviteId') then return jsonb_build_object('error','invalid_request'); end if;
  select * into invitation from renfo_meetups_private.invites where invitee=actor and
    (digest=args->>'digest' or id=(args->>'inviteId')::uuid);
  if not found then return jsonb_build_object('error','invite_unavailable'); end if;
  perform pg_advisory_xact_lock(hashtextextended(invitation.group_id::text,2));
  t:=clock_timestamp();
  select * into invitation from renfo_meetups_private.invites where id=invitation.id and invitee=actor and used_by is null and expires_at>t;
  if not found then return jsonb_build_object('error','invite_unavailable'); end if;
  select * into party from renfo_meetups_private.groups where id=invitation.group_id and expires_at>t;
  if not found or not renfo_meetups_private.are_friends(actor,party.owner) then return jsonb_build_object('error','invite_unavailable'); end if;
  if not renfo_friends_private.account_active(actor)
     or not renfo_friends_private.account_active(party.owner) then return jsonb_build_object('error','invite_unavailable'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'alias',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'avatar_url','/api/avatars/'||p.id::text,'sharing',false,'location',null) order by lower(p.username),m.id),'[]'::jsonb)
    into people from renfo_meetups_private.members m join public.profiles p on p.id=m.user_id
    where m.group_id=party.id and (m.user_id=actor or renfo_meetups_private.are_friends(actor,m.user_id))
    and (m.user_id=party.owner or renfo_meetups_private.are_friends(party.owner,m.user_id));
  return jsonb_build_object('id',party.id,'name',party.name,'expiresAt',least(party.expires_at,invitation.expires_at),
    'inviteId',invitation.id,'members',people,'serverNow',t);
end; $$;

create or replace function public.renfo_people_nearby_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  target uuid; lo uuid; hi uuid; pair renfo_people_private.nearby_pairs%rowtype;
  own renfo_people_private.grants%rowtype; peer renfo_people_private.grants%rowtype;
  t timestamptz;
  my_token text; their_token text; my_until timestamptz; their_until timestamptz; supplied text;
begin
  if actor is null then return jsonb_build_object('error','not_signed_in'); end if;
  if not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in'); end if;
  if op not in ('nearby_start','nearby_state','nearby_stop') then return jsonb_build_object('error','invalid_request'); end if;
  target:=(args->>'targetId')::uuid;
  if target is null or target=actor then return jsonb_build_object('error','invalid_request'); end if;
  lo:=least(actor,target); hi:=greatest(actor,target);
  perform pg_advisory_xact_lock(hashtextextended(actor::text,5));
  perform pg_advisory_xact_lock(hashtextextended(lo::text||':'||hi::text,4));
  if not renfo_meetups_private.are_friends(actor,target) then return jsonb_build_object('error','unavailable'); end if;
  select * into pair from renfo_people_private.nearby_pairs where low_id=lo and high_id=hi for update;
  if not found then return jsonb_build_object('error','unavailable'); end if;
  t:=clock_timestamp();
  if not renfo_friends_private.account_active(actor) or not renfo_friends_private.account_active(target) then return jsonb_build_object('error','unavailable'); end if;
  if op='nearby_stop' or pair.low_until<=t or pair.high_until<=t then
    update renfo_people_private.nearby_pairs set revision=gen_random_uuid(),low_token=null,high_token=null,low_until=null,high_until=null
      where low_id=lo and high_id=hi;
    if op='nearby_stop' then return jsonb_build_object('stopped',true); end if;
    return jsonb_build_object('error','sharing_unavailable');
  end if;
  select * into own from renfo_people_private.grants where sharer=actor and recipient=target;
  select * into peer from renfo_people_private.grants where sharer=target and recipient=actor;
  if own.revision is distinct from (args->>'revision')::uuid or pair.revision is distinct from (args->>'nearbyRevision')::uuid
    or own.grant_until is null or own.grant_until<=t or own.lease_until is null or own.lease_until<=t or own.sample_until is null or own.sample_until<=t
    or peer.grant_until is null or peer.grant_until<=t or peer.lease_until is null or peer.lease_until<=t or peer.sample_until is null or peer.sample_until<=t
    or own.latitude is null or own.longitude is null or peer.latitude is null or peer.longitude is null then
    -- A stale grant never yields tokens; future renewal rotates the epoch
    -- through the grant trigger. If stale token material exists, purge now.
    if pair.revision=(args->>'nearbyRevision')::uuid and (own.sample_until is null or own.sample_until<=t or peer.sample_until is null or peer.sample_until<=t or own.lease_until is null or own.lease_until<=t or peer.lease_until is null or peer.lease_until<=t or own.grant_until is null or own.grant_until<=t or peer.grant_until is null or peer.grant_until<=t) then
      update renfo_people_private.nearby_pairs set revision=gen_random_uuid(),low_token=null,high_token=null,low_until=null,high_until=null where low_id=lo and high_id=hi;
    end if;
    return jsonb_build_object('error','sharing_unavailable');
  end if;
  if actor=lo then my_token:=pair.low_token; their_token:=pair.high_token; their_until:=pair.high_until;
  else my_token:=pair.high_token; their_token:=pair.low_token; their_until:=pair.low_until; end if;
  if op='nearby_start' then
    supplied:=args->>'token';
    if supplied is null or char_length(supplied) not between 1 and 8192 or supplied !~ '^[A-Za-z0-9+/]+={0,2}$' then return jsonb_build_object('error','invalid_request'); end if;
    -- A repeated exact start is safe. Replacing an already opted-in session
    -- must stop first and use the resulting fresh epoch.
    if my_token is not null and my_token<>supplied then return jsonb_build_object('error','refresh_required'); end if;
    my_token:=supplied;
  elsif my_token is null then return jsonb_build_object('error','sharing_unavailable');
  end if;
  my_until:=least(t+interval '35 seconds',own.grant_until,peer.grant_until);
  if actor=lo then update renfo_people_private.nearby_pairs set low_token=my_token,low_until=my_until where low_id=lo and high_id=hi;
  else update renfo_people_private.nearby_pairs set high_token=my_token,high_until=my_until where low_id=lo and high_id=hi; end if;
  -- Each side can only obtain the *other* token after both explicit starts.
  if their_token is null or their_until is null or their_until<=t then
    return jsonb_build_object('token',null,'expiresAt',null,'serverNow',t);
  end if;
  return jsonb_build_object('token',their_token,'serverNow',t,
    'expiresAt',least(my_until,their_until,own.grant_until,peer.grant_until,own.lease_until,peer.lease_until,own.sample_until,peer.sample_until));
end; $$;
