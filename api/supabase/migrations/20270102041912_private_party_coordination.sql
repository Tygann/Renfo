-- Party coordination is a manually chosen shared place, never a location
-- sample. Both the stationary point and manually reported status live only
-- within the existing expiring party and die with membership/group deletion.
alter table renfo_meetups_private.groups
  add column meeting_label text,
  add column meeting_latitude numeric(7,5),
  add column meeting_longitude numeric(8,5),
  add column meeting_revision uuid not null default gen_random_uuid(),
  add constraint party_meeting_point_shape check (
    (meeting_label is null and meeting_latitude is null and meeting_longitude is null)
    or (meeting_label is not null and meeting_latitude is not null and meeting_longitude is not null
      and char_length(meeting_label) between 1 and 60 and meeting_label !~ '[[:cntrl:]]'
      and meeting_latitude between -90 and 90 and meeting_longitude between -180 and 180)
  );
alter table renfo_meetups_private.members
  add column arrived boolean not null default false,
  add column arrival_revision uuid not null default gen_random_uuid();

create function public.renfo_party_coordination_command(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  gid uuid; party renfo_meetups_private.groups%rowtype; me renfo_meetups_private.members%rowtype;
  t timestamptz; lat numeric; lon numeric; label text; desired boolean; result jsonb;
begin
  if actor is null or not renfo_friends_private.account_active(actor) then
    return jsonb_build_object('error','not_signed_in');
  end if;
  if op not in ('coordination','set_rendezvous','clear_rendezvous','set_arrival') or
    coalesce(args->>'groupId','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then
    return jsonb_build_object('error','invalid_request');
  end if;
  gid:=(args->>'groupId')::uuid;
  -- Same actor/group lock order as existing party logic, including leave,
  -- close and member removal. are_friends locks the accepted owner edge.
  perform pg_advisory_xact_lock(hashtextextended(actor::text,1));
  perform pg_advisory_xact_lock(hashtextextended(gid::text,2));
  t:=clock_timestamp();
  if not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in'); end if;
  select * into party from renfo_meetups_private.groups g where g.id=gid and g.expires_at>t for key share;
  if not found then return jsonb_build_object('error','unavailable'); end if;
  select * into me from renfo_meetups_private.members m where m.group_id=gid and m.user_id=actor for key share;
  if not found or (party.owner<>actor and not renfo_meetups_private.are_friends(actor,party.owner)) then
    return jsonb_build_object('error','unavailable');
  end if;
  if op in ('set_rendezvous','clear_rendezvous') then
    if party.owner<>actor then return jsonb_build_object('error','unavailable'); end if;
    if coalesce(args->>'expectedMeetingRevision','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then
      return jsonb_build_object('error','invalid_request');
    end if;
    if op='set_rendezvous' then
      if jsonb_typeof(args->'latitude') is distinct from 'number' or jsonb_typeof(args->'longitude') is distinct from 'number'
        or jsonb_typeof(args->'label') is distinct from 'string' then return jsonb_build_object('error','invalid_request'); end if;
      lat:=(args->>'latitude')::numeric; lon:=(args->>'longitude')::numeric; label:=trim(args->>'label');
      if lat not between -90 and 90 or lon not between -180 and 180 or lat<>round(lat,5) or lon<>round(lon,5)
        or char_length(label) not between 1 and 60 or label ~ '[[:cntrl:]]' then return jsonb_build_object('error','invalid_request'); end if;
    end if;
    -- Retrying an already-confirmed point is idempotent. Changing a stale
    -- revision is not; a concurrently selected new point is never overwritten.
    if party.meeting_label is distinct from label or party.meeting_latitude is distinct from lat or party.meeting_longitude is distinct from lon then
      if (args->>'expectedMeetingRevision')::uuid is distinct from party.meeting_revision then
        return jsonb_build_object('error','refresh_required');
      end if;
      update renfo_meetups_private.groups g set meeting_label=label,meeting_latitude=lat,
        meeting_longitude=lon,meeting_revision=gen_random_uuid() where g.id=gid returning * into party;
      update renfo_meetups_private.members m set arrived=false,arrival_revision=gen_random_uuid()
        where m.group_id=gid;
      select * into me from renfo_meetups_private.members m where m.group_id=gid and m.user_id=actor;
    end if;
  elsif op='set_arrival' then
    if jsonb_typeof(args->'arrived') is distinct from 'boolean'
      or coalesce(args->>'expectedMeetingRevision','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
      or coalesce(args->>'expectedArrivalRevision','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then
      return jsonb_build_object('error','invalid_request');
    end if;
    if party.meeting_label is null or (args->>'expectedMeetingRevision')::uuid is distinct from party.meeting_revision then
      return jsonb_build_object('error','refresh_required');
    end if;
    desired:=(args->>'arrived')::boolean;
    if me.arrived is distinct from desired then
      if (args->>'expectedArrivalRevision')::uuid is distinct from me.arrival_revision then
        return jsonb_build_object('error','refresh_required');
      end if;
      update renfo_meetups_private.members m set arrived=desired,arrival_revision=gen_random_uuid()
        where m.id=me.id returning * into me;
    end if;
  end if;
  -- Match the existing party roster authorization. A member who blocks/
  -- unfriends another cannot observe that person's status, and a former
  -- member cannot observe even the stationary meeting point.
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'alias',
    case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,
    'arrived',m.arrived) order by p.username,m.id),'[]'::jsonb) into result
    from renfo_meetups_private.members m join public.profiles p on p.id=m.user_id
    where m.group_id=gid and (m.user_id=actor or renfo_meetups_private.are_friends(actor,m.user_id))
      and (m.user_id=party.owner or renfo_meetups_private.are_friends(party.owner,m.user_id));
  return jsonb_build_object('groupId',gid,'memberId',me.id,'isOwner',party.owner=actor,
    'meetingRevision',party.meeting_revision,'arrivalRevision',me.arrival_revision,
    'rendezvous',case when party.meeting_label is not null then jsonb_build_object(
      'label',party.meeting_label,'latitude',party.meeting_latitude,'longitude',party.meeting_longitude) else null end,
    'members',result,'serverNow',t,'expiresAt',party.expires_at);
end; $$;
revoke all on function public.renfo_party_coordination_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_party_coordination_command(uuid,text,jsonb) to service_role;
