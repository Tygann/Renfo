-- Directed, explicit foreground location grants. Friendship/party membership alone never grants access.
-- Existing pilot, database roles, and public data remain unchanged. No client grants or Realtime.
create schema renfo_people_private;
revoke all on schema renfo_people_private from public,anon,authenticated;
grant usage on schema renfo_people_private to service_role;

create table renfo_people_private.grants (
  sharer uuid not null,
  recipient uuid not null,
  low_id uuid generated always as (least(sharer,recipient)) stored,
  high_id uuid generated always as (greatest(sharer,recipient)) stored,
  revision uuid not null default gen_random_uuid(),
  grant_until timestamptz,
  lease_until timestamptz,
  latitude numeric(6,3), longitude numeric(7,3),
  sample_until timestamptz, last_sample_at timestamptz,
  primary key(sharer,recipient),
  foreign key(low_id,high_id) references renfo_friends_private.edges(low_id,high_id) on delete cascade,
  check(sharer<>recipient)
);
create index people_grants_edge on renfo_people_private.grants(low_id,high_id);
create index people_grants_recipient on renfo_people_private.grants(recipient,sharer);
alter table renfo_people_private.grants enable row level security;
revoke all on renfo_people_private.grants from public,anon,authenticated;
grant select,insert,update,delete on renfo_people_private.grants to service_role;

-- Seed disarmed revisions only. New friendships get new revisions; revocation
-- cascades through the accepted edge FK, including account removal.
insert into renfo_people_private.grants(sharer,recipient)
select low_id,high_id from renfo_friends_private.edges where accepted
union all select high_id,low_id from renfo_friends_private.edges where accepted;
create function renfo_people_private.sync_edge() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.accepted then
    insert into renfo_people_private.grants(sharer,recipient)
      values(new.low_id,new.high_id),(new.high_id,new.low_id) on conflict do nothing;
  else
    delete from renfo_people_private.grants where low_id=new.low_id and high_id=new.high_id;
  end if;
  return new;
end; $$;
revoke all on function renfo_people_private.sync_edge() from public,anon,authenticated;
grant execute on function renfo_people_private.sync_edge() to service_role;
create trigger sync_people_grants after insert or update of accepted on renfo_friends_private.edges
for each row execute function renfo_people_private.sync_edge();

create function public.renfo_purge_people() returns void
language plpgsql security invoker set search_path='' as $$
begin
  update renfo_people_private.grants set grant_until=null,lease_until=null,revision=gen_random_uuid(),
    latitude=null,longitude=null,sample_until=null,last_sample_at=null
    where grant_until<=now() or lease_until<=now();
  update renfo_people_private.grants set latitude=null,longitude=null,sample_until=null where sample_until<=now();
end; $$;
revoke all on function public.renfo_purge_people() from public,anon,authenticated;
grant execute on function public.renfo_purge_people() to service_role;

create function public.renfo_people_command(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  target uuid; own renfo_people_private.grants%rowtype; t timestamptz;
  lat numeric; lon numeric; age_ms integer; response jsonb;
begin
  if actor is null then return jsonb_build_object('error','not_signed_in'); end if;
  if op='availability' then return jsonb_build_object('enabled',renfo_friends_private.pilot_active(actor)); end if;
  if not renfo_friends_private.pilot_active(actor) then return jsonb_build_object('error','pilot_unavailable'); end if;
  if op not in ('state','start','location','stop','stop_all') then return jsonb_build_object('error','invalid_request'); end if;
  -- One writer per actor; sorted pair lock matches Friends mutations. The
  -- accepted edge and pilot rows are locked by are_friends through commit.
  perform pg_advisory_xact_lock(hashtextextended(actor::text,5));
  if op in ('start','location','stop') then
    target:=(args->>'targetId')::uuid;
    if target is null or target=actor then return jsonb_build_object('error','invalid_request'); end if;
    perform pg_advisory_xact_lock(hashtextextended(least(actor,target)::text||':'||greatest(actor,target)::text,4));
    if not renfo_meetups_private.are_friends(actor,target) then return jsonb_build_object('error','unavailable'); end if;
  end if;
  t:=clock_timestamp();
  if not exists(select 1 from renfo_friends_private.pilot_accounts p where p.user_id=actor and p.expires_at>t) then return jsonb_build_object('error','pilot_unavailable'); end if;
  if target is not null and not exists(select 1 from renfo_friends_private.pilot_accounts p where p.user_id=target and p.expires_at>t) then return jsonb_build_object('error','unavailable'); end if;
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
  -- Only accepted, currently enrolled, unblocked friends may appear. The
  -- incoming grant is independent from any caller grant or party membership.
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id, 'alias',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,
    'avatar_url','/api/avatars/'||p.id::text,
    'revision',outgoing.revision,
    'leaseUntil',case when outgoing.lease_until>t and outgoing.grant_until>t then least(outgoing.lease_until,me.expires_at,them.expires_at) else null end,
    'grantUntil',case when outgoing.lease_until>t and outgoing.grant_until>t then least(outgoing.grant_until,me.expires_at,them.expires_at) else null end,
    'sharing',coalesce(incoming.grant_until>t and incoming.lease_until>t and incoming.sample_until>t and incoming.latitude is not null and incoming.longitude is not null,false),
    'location',case when incoming.grant_until>t and incoming.lease_until>t and incoming.sample_until>t and incoming.latitude is not null and incoming.longitude is not null then
      jsonb_build_object('latitude',incoming.latitude,'longitude',incoming.longitude,'expiresAt',least(incoming.grant_until,incoming.lease_until,incoming.sample_until,me.expires_at,them.expires_at)) else null end
    ) order by lower(p.username),p.id),'[]'::jsonb) into response
  from renfo_people_private.grants outgoing
  join renfo_people_private.grants incoming on incoming.sharer=outgoing.recipient and incoming.recipient=outgoing.sharer
  join public.profiles p on p.id=outgoing.recipient
  join renfo_friends_private.pilot_accounts me on me.user_id=actor and me.expires_at>t
  join renfo_friends_private.pilot_accounts them on them.user_id=p.id and them.expires_at>t
  where outgoing.sharer=actor and renfo_meetups_private.are_friends(actor,p.id);
  return jsonb_build_object('members',response,'serverNow',t);
end; $$;
revoke all on function public.renfo_people_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_people_command(uuid,text,jsonb) to service_role;

-- Preview only the intended friend, an active unconsumed invitation, and
-- party members that recipient is already accepted friends with. This never
-- joins, changes consent, returns location, or exposes a bearer token.
create function public.renfo_meetup_preview(actor uuid,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare invitation renfo_meetups_private.invites%rowtype;
  party renfo_meetups_private.groups%rowtype; t timestamptz; people jsonb;
begin
  if actor is null then return jsonb_build_object('error','not_signed_in'); end if;
  if not renfo_friends_private.pilot_active(actor) then return jsonb_build_object('error','pilot_unavailable'); end if;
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
  if not exists(select 1 from renfo_friends_private.pilot_accounts p where p.user_id=actor and p.expires_at>t)
     or not exists(select 1 from renfo_friends_private.pilot_accounts p where p.user_id=party.owner and p.expires_at>t) then return jsonb_build_object('error','invite_unavailable'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'alias',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'avatar_url','/api/avatars/'||p.id::text,'sharing',false,'location',null) order by lower(p.username),m.id),'[]'::jsonb)
    into people from renfo_meetups_private.members m join public.profiles p on p.id=m.user_id
    join renfo_friends_private.pilot_accounts enrolled on enrolled.user_id=p.id and enrolled.expires_at>t
    where m.group_id=party.id and (m.user_id=actor or renfo_meetups_private.are_friends(actor,m.user_id))
    and (m.user_id=party.owner or renfo_meetups_private.are_friends(party.owner,m.user_id));
  return jsonb_build_object('id',party.id,'name',party.name,'expiresAt',least(party.expires_at,invitation.expires_at),
    'inviteId',invitation.id,'members',people,'serverNow',t);
end; $$;
revoke all on function public.renfo_meetup_preview(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_meetup_preview(uuid,jsonb) to service_role;
