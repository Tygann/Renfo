-- Member-authorized event coordination. Old RSVP identities remain private.
alter table renfo_guilds_private.rsvps add column share_response boolean not null default false;
alter table renfo_guilds_private.events add column meeting_latitude double precision;
alter table renfo_guilds_private.events add column meeting_longitude double precision;
alter table renfo_guilds_private.events add constraint guild_events_meeting_point check (
 (meeting_latitude is null and meeting_longitude is null) or
 (meeting_latitude is not null and meeting_longitude is not null and meeting_latitude between -90 and 90 and meeting_longitude between -180 and 180)
);
create or replace function public.renfo_guild_event_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare gid uuid; iid uuid; rid uuid; managing boolean; member_ boolean; p renfo_guilds_private.posts%rowtype;
 e renfo_guilds_private.events%rowtype; receipt renfo_guilds_private.receipts%rowtype; result jsonb; attempts integer; rev integer;
 title_ text; spot text; tz text; fid integer; starts timestamptz; ends timestamptz; choice text; cursor_id uuid; cursor_at timestamptz;
 attendees jsonb; more_attendees boolean; attendee_cursor uuid; share_response_ boolean; lat double precision; lng double precision;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if op not in ('list','detail','create','edit','cancel','rsvp','clear_rsvp') then return jsonb_build_object('error','invalid_request');end if;
 gid:=(args->>'guildId')::uuid;iid:=(args->>'itemId')::uuid;
 if gid is null or (op<>'list' and iid is null) then return jsonb_build_object('error','invalid_request');end if;
 if op in ('list','detail') then perform pg_advisory_xact_lock_shared(hashtextextended(gid::text,32));
 else perform pg_advisory_xact_lock(hashtextextended(actor::text,31));perform pg_advisory_xact_lock(hashtextextended(gid::text,32));end if;
 select true,(m.admin or g.owner_id=actor) into member_,managing from renfo_guilds_private.members m join renfo_guilds_private.guilds g on g.id=m.guild_id where m.guild_id=gid and m.user_id=actor;
 if member_ is distinct from true then return jsonb_build_object('error','unavailable');end if;
 if op='list' then
  cursor_id:=(args->>'afterId')::uuid;cursor_at:=(args->>'afterAt')::timestamptz;
  if (cursor_id is null)<>(cursor_at is null) then return jsonb_build_object('error','invalid_request');end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'title',x.body,'festivalId',x.festival_id,'festivalName',x.festival_name,'startsAt',x.starts_at,'endsAt',x.ends_at,'timezone',x.timezone,'meetingSpot',x.meeting_spot,'cancelled',x.cancelled,'revision',x.revision) order by x.starts_at,x.id),'[]'::jsonb) into result
  from(select pp.id,pp.body,pp.revision,ee.festival_id,case when f.is_published is not false and char_length(btrim(f.name)) between 1 and 300 then f.name else null end festival_name,ee.starts_at,ee.ends_at,ee.timezone,ee.meeting_spot,ee.cancelled from renfo_guilds_private.posts pp join renfo_guilds_private.events ee on ee.id=pp.id left join public.festivals f on f.id=ee.festival_id where pp.guild_id=gid and not renfo_guilds_private.blocked(actor,pp.author_id) and ee.ends_at>=now() and (cursor_id is null or (ee.starts_at,pp.id)>(cursor_at,cursor_id)) order by ee.starts_at,pp.id limit 20)x;
  return jsonb_build_object('items',result);
 end if;
 if op<>'create' then
  select * into p from renfo_guilds_private.posts pp where pp.guild_id=gid and pp.id=iid and pp.kind='event' and not renfo_guilds_private.blocked(actor,pp.author_id);
  if not found then return jsonb_build_object('error','unavailable');end if;
  select * into e from renfo_guilds_private.events ee where ee.id=iid;
  if not found then return jsonb_build_object('error','unavailable');end if;
 end if;
 if op='detail' then
  attendee_cursor:=(args->>'afterAttendeeId')::uuid;
  select jsonb_build_object('going',count(*) filter(where r.response='going'),'maybe',count(*) filter(where r.response='maybe'),'notGoing',count(*) filter(where r.response='not_going')) into result
   from renfo_guilds_private.rsvps r join renfo_guilds_private.members m on m.guild_id=gid and m.user_id=r.user_id
   where r.event_id=iid and renfo_friends_private.account_active(r.user_id) and not renfo_guilds_private.blocked(actor,r.user_id);
  -- Existing RSVPs remain private by default. Counts reflect all eligible
  -- responses; identity is returned only after a member elects to share it.
  with roster as (
   select r.user_id,r.response,case when pr.username is null or position('@' in pr.username)>0 or char_length(btrim(pr.username)) not between 1 and 100
     then 'Renfo member' else pr.username end username
   from renfo_guilds_private.rsvps r
   join renfo_guilds_private.members m on m.guild_id=gid and m.user_id=r.user_id
   join public.profiles pr on pr.id=r.user_id
   where r.event_id=iid and r.share_response and renfo_friends_private.account_active(r.user_id)
     and not renfo_guilds_private.blocked(actor,r.user_id)
     and (attendee_cursor is null or r.user_id>attendee_cursor)
   order by r.user_id limit 101
  ), numbered as (
   select *,row_number() over(order by user_id) n from roster
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',user_id,'username',username,'response',response) order by user_id) filter(where n<=100),'[]'::jsonb), count(*)>100
  into attendees,more_attendees from numbered;
  return jsonb_build_object('event',jsonb_build_object('id',iid,'title',p.body,'festivalId',e.festival_id,
   'festivalName',(select f.name from public.festivals f where f.id=e.festival_id and f.is_published is not false and char_length(btrim(f.name)) between 1 and 300),
   'startsAt',e.starts_at,'endsAt',e.ends_at,'timezone',e.timezone,'meetingSpot',e.meeting_spot,
   'meetingPoint',case when e.meeting_latitude is null then null else jsonb_build_object('latitude',e.meeting_latitude,'longitude',e.meeting_longitude) end,
   'cancelled',e.cancelled,'revision',p.revision,'canManage',p.author_id=actor or managing,'canReport',p.author_id<>actor,'counts',result,
   'response',(select r.response from renfo_guilds_private.rsvps r where r.event_id=iid and r.user_id=actor),
   'shareResponse',coalesce((select r.share_response from renfo_guilds_private.rsvps r where r.event_id=iid and r.user_id=actor),false),
   'attendees',attendees,'moreAttendees',more_attendees));
 end if;
 rid:=(args->>'requestId')::uuid;rev:=(args->>'revision')::integer;
 if rid is null then return jsonb_build_object('error','invalid_request');end if;
 delete from renfo_guilds_private.receipts r where r.actor_id=actor and r.expires_at<=now();
 select * into receipt from renfo_guilds_private.receipts r where r.actor_id=actor and r.request_id=rid;
 if found then
  if receipt.op<>'event:'||op or receipt.args<>jsonb_build_object('digest',encode(sha256(convert_to(args::text,'UTF8')),'hex')) then return jsonb_build_object('error','refresh_required');end if;
  return jsonb_build_object('ok',true,'id',iid);
 end if;
 insert into renfo_guilds_private.quota as q values(actor,1,now()+interval '15 minutes')
 on conflict(actor_id) do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
 if attempts>30 and op not in ('cancel','clear_rsvp') and not (op='rsvp' and coalesce(args->>'shareResponse','false')='false' and exists(select 1 from renfo_guilds_private.rsvps r where r.event_id=iid and r.user_id=actor and r.share_response)) then return jsonb_build_object('error','try_later');end if;
 if op in ('create','edit') then
  title_:=btrim(args->>'title');spot:=btrim(args->>'meetingSpot');tz:=args->>'timezone';fid:=(args->>'festivalId')::integer;
  if title_ is null or char_length(title_) not between 1 and 160 or spot is null or char_length(spot) not between 1 and 500
    or fid is null or not exists(select 1 from public.festivals where id=fid and is_published is not false) or tz is null or not exists(select 1 from pg_catalog.pg_timezone_names z where z.name=tz)
    or coalesce(args->>'startsAt','')!~'(Z|[+-][0-9]{2}:[0-9]{2})$' or coalesce(args->>'endsAt','')!~'(Z|[+-][0-9]{2}:[0-9]{2})$' then return jsonb_build_object('error','invalid_request');end if;
  if not renfo_guilds_private.safe_content(title_) or not renfo_guilds_private.safe_content(spot) then return jsonb_build_object('error','content_rejected');end if;
  starts:=(args->>'startsAt')::timestamptz;ends:=(args->>'endsAt')::timestamptz;
  if not isfinite(starts) or not isfinite(ends) or (starts<now() and not (op='edit' and starts=e.starts_at and e.ends_at>now() and ends>now())) or ends<=starts then return jsonb_build_object('error','invalid_request');end if;
  -- A manually selected coordinate is optional and explicit. Legacy editors
  -- omit both fields, preserving a previously selected meeting point.
  if args ? 'meetingPoint' then
   if jsonb_typeof(args->'meetingPoint')<>'object' or args ? 'clearMeetingPoint'
      or jsonb_typeof(args->'meetingPoint'->'latitude') is distinct from 'number'
      or jsonb_typeof(args->'meetingPoint'->'longitude') is distinct from 'number' then return jsonb_build_object('error','invalid_request');end if;
   lat:=(args->'meetingPoint'->>'latitude')::double precision;lng:=(args->'meetingPoint'->>'longitude')::double precision;
   if lat is null or lng is null or not (lat between -90 and 90 and lng between -180 and 180) then return jsonb_build_object('error','invalid_request');end if;
   lat:=round(lat::numeric,5);lng:=round(lng::numeric,5);
  elsif args ? 'clearMeetingPoint' then
   if jsonb_typeof(args->'clearMeetingPoint')<>'boolean' or (args->>'clearMeetingPoint')::boolean is distinct from true then return jsonb_build_object('error','invalid_request');end if;
   lat:=null;lng:=null;
  elsif op='edit' then
   lat:=e.meeting_latitude;lng:=e.meeting_longitude;
  end if;
  if op='create' then
   insert into renfo_guilds_private.posts(id,guild_id,author_id,body,kind) values(iid,gid,actor,title_,'event') on conflict do nothing;
   if not exists(select 1 from renfo_guilds_private.posts pp where pp.id=iid and pp.guild_id=gid and pp.author_id=actor and pp.kind='event' and pp.body=title_) then return jsonb_build_object('error','refresh_required');end if;
   insert into renfo_guilds_private.events(id,festival_id,starts_at,ends_at,timezone,meeting_spot,meeting_latitude,meeting_longitude) values(iid,fid,starts,ends,tz,spot,lat,lng) on conflict do nothing;
   if not exists(select 1 from renfo_guilds_private.events ee where ee.id=iid and ee.festival_id=fid and ee.starts_at=starts and ee.ends_at=ends and ee.timezone=tz and ee.meeting_spot=spot and ee.meeting_latitude is not distinct from lat and ee.meeting_longitude is not distinct from lng) then return jsonb_build_object('error','refresh_required');end if;
  else
   if e.cancelled or (p.author_id<>actor and managing is distinct from true) then return jsonb_build_object('error','unavailable');end if;
   if p.revision is distinct from rev then return jsonb_build_object('error','refresh_required');end if;
   update renfo_guilds_private.posts set body=title_,revision=revision+1 where id=iid;
   update renfo_guilds_private.events set festival_id=fid,starts_at=starts,ends_at=ends,timezone=tz,meeting_spot=spot,meeting_latitude=lat,meeting_longitude=lng where id=iid;
  end if;
 elsif op='cancel' then
  if p.author_id<>actor and managing is distinct from true then return jsonb_build_object('error','unavailable');end if;
  if not e.cancelled then
   if p.revision is distinct from rev then return jsonb_build_object('error','refresh_required');end if;
   update renfo_guilds_private.events set cancelled=true where id=iid;
   update renfo_guilds_private.posts set revision=revision+1 where id=iid;
  end if;
 elsif op='rsvp' then
  choice:=args->>'response';if choice is null or choice not in ('going','maybe','not_going') then return jsonb_build_object('error','invalid_request');end if;
  if e.cancelled or e.ends_at<=now() then return jsonb_build_object('error','unavailable');end if;
  if args ? 'shareResponse' and jsonb_typeof(args->'shareResponse')<>'boolean' then return jsonb_build_object('error','invalid_request');end if;
  share_response_:=coalesce((args->>'shareResponse')::boolean,false);
  insert into renfo_guilds_private.rsvps(event_id,user_id,response,share_response) values(iid,actor,choice,share_response_)
  on conflict(event_id,user_id) do update set response=excluded.response,share_response=excluded.share_response;
 else delete from renfo_guilds_private.rsvps r where r.event_id=iid and r.user_id=actor;
 end if;
 insert into renfo_guilds_private.receipts(actor_id,request_id,op,args,guild_id,expires_at) values(actor,rid,'event:'||op,jsonb_build_object('digest',encode(sha256(convert_to(args::text,'UTF8')),'hex')),gid,now()+interval '24 hours');
 return jsonb_build_object('ok',true,'id',iid);
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_guild_event_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_event_command(uuid,text,jsonb) to service_role;
