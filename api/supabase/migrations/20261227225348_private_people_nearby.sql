-- Direct Nearby uses a separate pair epoch and token exchange from Parties.
-- Both directed grants must already be actively sharing fresh coarse samples.
create table renfo_people_private.nearby_pairs (
  low_id uuid not null,
  high_id uuid not null,
  revision uuid not null default gen_random_uuid(),
  low_token text check(low_token is null or char_length(low_token) between 1 and 8192),
  high_token text check(high_token is null or char_length(high_token) between 1 and 8192),
  low_until timestamptz,
  high_until timestamptz,
  primary key(low_id,high_id),
  foreign key(low_id,high_id) references renfo_friends_private.edges(low_id,high_id) on delete cascade,
  check(low_id<high_id)
);
create index people_nearby_high_id on renfo_people_private.nearby_pairs(high_id);
alter table renfo_people_private.nearby_pairs enable row level security;
revoke all on renfo_people_private.nearby_pairs from public,anon,authenticated;
grant select,insert,update,delete on renfo_people_private.nearby_pairs to service_role;
insert into renfo_people_private.nearby_pairs(low_id,high_id)
select low_id,high_id from renfo_friends_private.edges where accepted;

create function renfo_people_private.sync_nearby_edge() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.accepted then
    insert into renfo_people_private.nearby_pairs(low_id,high_id) values(new.low_id,new.high_id) on conflict do nothing;
  else
    delete from renfo_people_private.nearby_pairs where low_id=new.low_id and high_id=new.high_id;
  end if;
  return new;
end; $$;
revoke all on function renfo_people_private.sync_nearby_edge() from public,anon,authenticated;
grant execute on function renfo_people_private.sync_nearby_edge() to service_role;
create trigger sync_direct_nearby_pair after insert or update of accepted on renfo_friends_private.edges
for each row execute function renfo_people_private.sync_nearby_edge();

-- A single shared pair revision prevents resurrection after either side
-- stops sharing, stops Nearby, or lets a freshness window lapse.
create function renfo_people_private.invalidate_nearby_grant() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.revision is distinct from new.revision or
    (old.sample_until is not null and (old.sample_until<=clock_timestamp() or new.sample_until is null or new.sample_until<=clock_timestamp())) then
    update renfo_people_private.nearby_pairs set revision=gen_random_uuid(),low_token=null,high_token=null,low_until=null,high_until=null
      where low_id=new.low_id and high_id=new.high_id;
  end if;
  return new;
end; $$;
revoke all on function renfo_people_private.invalidate_nearby_grant() from public,anon,authenticated;
grant execute on function renfo_people_private.invalidate_nearby_grant() to service_role;
create trigger invalidate_direct_nearby_grant after update on renfo_people_private.grants
for each row execute function renfo_people_private.invalidate_nearby_grant();

-- Reuse the already tested directed grant implementation. This wrapper only
-- adds a per-pair epoch; it cannot read or expose token material.
alter function public.renfo_people_command(uuid,text,jsonb) rename to renfo_people_grant_command;
create function public.renfo_people_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare response jsonb; members jsonb; t timestamptz;
begin
  response:=public.renfo_people_grant_command(actor,op,args);
  if not (response ? 'members') then return response; end if;
  t:=clock_timestamp();
  update renfo_people_private.nearby_pairs set revision=gen_random_uuid(),low_token=null,high_token=null,low_until=null,high_until=null
    where (low_id=actor or high_id=actor) and (low_until<=t or high_until<=t);
  select coalesce(jsonb_agg(item.value||jsonb_build_object('nearbyRevision',n.revision) order by item.ordinality),'[]'::jsonb) into members
    from jsonb_array_elements(response->'members') with ordinality as item(value,ordinality)
    join renfo_people_private.nearby_pairs n on n.low_id=least(actor,(item.value->>'id')::uuid) and n.high_id=greatest(actor,(item.value->>'id')::uuid);
  return jsonb_set(response,'{members}',members);
end; $$;
revoke all on function public.renfo_people_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_people_command(uuid,text,jsonb) to service_role;

create function public.renfo_people_nearby_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  target uuid; lo uuid; hi uuid; pair renfo_people_private.nearby_pairs%rowtype;
  own renfo_people_private.grants%rowtype; peer renfo_people_private.grants%rowtype;
  t timestamptz; owner_expiry timestamptz; peer_expiry timestamptz;
  my_token text; their_token text; my_until timestamptz; their_until timestamptz; supplied text;
begin
  if actor is null then return jsonb_build_object('error','not_signed_in'); end if;
  if not renfo_friends_private.pilot_active(actor) then return jsonb_build_object('error','pilot_unavailable'); end if;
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
  select expires_at into owner_expiry from renfo_friends_private.pilot_accounts where user_id=actor and expires_at>t;
  select expires_at into peer_expiry from renfo_friends_private.pilot_accounts where user_id=target and expires_at>t;
  if owner_expiry is null or peer_expiry is null then return jsonb_build_object('error','unavailable'); end if;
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
  my_until:=least(t+interval '35 seconds',own.grant_until,peer.grant_until,owner_expiry,peer_expiry);
  if actor=lo then update renfo_people_private.nearby_pairs set low_token=my_token,low_until=my_until where low_id=lo and high_id=hi;
  else update renfo_people_private.nearby_pairs set high_token=my_token,high_until=my_until where low_id=lo and high_id=hi; end if;
  -- Each side can only obtain the *other* token after both explicit starts.
  if their_token is null or their_until is null or their_until<=t then
    return jsonb_build_object('token',null,'expiresAt',null,'serverNow',t);
  end if;
  return jsonb_build_object('token',their_token,'serverNow',t,
    'expiresAt',least(my_until,their_until,own.grant_until,peer.grant_until,own.lease_until,peer.lease_until,own.sample_until,peer.sample_until,owner_expiry,peer_expiry));
end; $$;
revoke all on function public.renfo_people_nearby_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_people_nearby_command(uuid,text,jsonb) to service_role;

-- Keep existing grant cleanup and clear residual tokens even if both clients
-- disappear. They are unreadable immediately after their logical deadlines.
create or replace function public.renfo_purge_people() returns void
language plpgsql security invoker set search_path='' as $$
begin
  update renfo_people_private.grants set grant_until=null,lease_until=null,revision=gen_random_uuid(),
    latitude=null,longitude=null,sample_until=null,last_sample_at=null
    where grant_until<=now() or lease_until<=now();
  update renfo_people_private.grants set latitude=null,longitude=null,sample_until=null where sample_until<=now();
  update renfo_people_private.nearby_pairs set revision=gen_random_uuid(),low_token=null,high_token=null,low_until=null,high_until=null
    where low_until<=now() or high_until<=now();
end; $$;
revoke all on function public.renfo_purge_people() from public,anon,authenticated;
grant execute on function public.renfo_purge_people() to service_role;
