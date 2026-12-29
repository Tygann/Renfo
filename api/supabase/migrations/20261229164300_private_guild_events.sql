-- Event entries share the feed identity; details and RSVP counts are member-only.
alter table renfo_guilds_private.posts drop constraint guild_post_kind;
alter table renfo_guilds_private.posts add constraint guild_post_kind check(kind in ('post','event'));
create table renfo_guilds_private.events(
 id uuid primary key references renfo_guilds_private.posts(id) on delete cascade,
 festival_id integer references public.festivals(id) on delete set null,
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 timezone text not null check(char_length(timezone)<=100),
 meeting_spot text not null check(char_length(btrim(meeting_spot)) between 1 and 500),
 cancelled boolean not null default false
);
create table renfo_guilds_private.rsvps(
 event_id uuid not null references renfo_guilds_private.events(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 response text not null check(response in ('going','maybe','not_going')),
 primary key(event_id,user_id)
);
create index guild_events_upcoming on renfo_guilds_private.events(starts_at,id);
create index guild_posts_kind on renfo_guilds_private.posts(guild_id,kind,id);
create index guild_rsvps_user on renfo_guilds_private.rsvps(user_id);
alter table renfo_guilds_private.events enable row level security;
alter table renfo_guilds_private.rsvps enable row level security;
revoke all on renfo_guilds_private.events,renfo_guilds_private.rsvps from public,anon,authenticated;
grant select,insert,update,delete on renfo_guilds_private.events,renfo_guilds_private.rsvps to service_role;
create function public.renfo_guild_event_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare gid uuid; iid uuid; rid uuid; managing boolean; member_ boolean; p renfo_guilds_private.posts%rowtype;
 e renfo_guilds_private.events%rowtype; receipt renfo_guilds_private.receipts%rowtype; result jsonb; attempts integer; rev integer;
 title_ text; spot text; tz text; fid integer; starts timestamptz; ends timestamptz; choice text; cursor_id uuid; cursor_at timestamptz;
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
  select jsonb_build_object('going',count(*) filter(where r.response='going'),'maybe',count(*) filter(where r.response='maybe'),'notGoing',count(*) filter(where r.response='not_going')) into result
  from renfo_guilds_private.rsvps r join renfo_guilds_private.members m on m.guild_id=gid and m.user_id=r.user_id where r.event_id=iid and not renfo_guilds_private.blocked(actor,r.user_id);
  return jsonb_build_object('event',jsonb_build_object('id',iid,'title',p.body,'festivalId',e.festival_id,'festivalName',(select f.name from public.festivals f where f.id=e.festival_id and f.is_published is not false and char_length(btrim(f.name)) between 1 and 300),'startsAt',e.starts_at,'endsAt',e.ends_at,'timezone',e.timezone,'meetingSpot',e.meeting_spot,'cancelled',e.cancelled,'revision',p.revision,'canManage',p.author_id=actor or managing,'canReport',p.author_id<>actor,'counts',result,'response',(select r.response from renfo_guilds_private.rsvps r where r.event_id=iid and r.user_id=actor)));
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
 if attempts>30 and op not in ('cancel','clear_rsvp') then return jsonb_build_object('error','try_later');end if;
 if op in ('create','edit') then
  title_:=btrim(args->>'title');spot:=btrim(args->>'meetingSpot');tz:=args->>'timezone';fid:=(args->>'festivalId')::integer;
  if title_ is null or char_length(title_) not between 1 and 160 or spot is null or char_length(spot) not between 1 and 500
    or fid is null or not exists(select 1 from public.festivals where id=fid and is_published is not false) or tz is null or not exists(select 1 from pg_catalog.pg_timezone_names z where z.name=tz)
    or coalesce(args->>'startsAt','')!~'(Z|[+-][0-9]{2}:[0-9]{2})$' or coalesce(args->>'endsAt','')!~'(Z|[+-][0-9]{2}:[0-9]{2})$' then return jsonb_build_object('error','invalid_request');end if;
  if not renfo_guilds_private.safe_content(title_) or not renfo_guilds_private.safe_content(spot) then return jsonb_build_object('error','content_rejected');end if;
  starts:=(args->>'startsAt')::timestamptz;ends:=(args->>'endsAt')::timestamptz;
  if not isfinite(starts) or not isfinite(ends) or (starts<now() and not (op='edit' and starts=e.starts_at and e.ends_at>now() and ends>now())) or ends<=starts then return jsonb_build_object('error','invalid_request');end if;
  if op='create' then
   insert into renfo_guilds_private.posts(id,guild_id,author_id,body,kind) values(iid,gid,actor,title_,'event') on conflict do nothing;
   if not exists(select 1 from renfo_guilds_private.posts pp where pp.id=iid and pp.guild_id=gid and pp.author_id=actor and pp.kind='event' and pp.body=title_) then return jsonb_build_object('error','refresh_required');end if;
   insert into renfo_guilds_private.events(id,festival_id,starts_at,ends_at,timezone,meeting_spot) values(iid,fid,starts,ends,tz,spot) on conflict do nothing;
   if not exists(select 1 from renfo_guilds_private.events ee where ee.id=iid and ee.festival_id=fid and ee.starts_at=starts and ee.ends_at=ends and ee.timezone=tz and ee.meeting_spot=spot) then return jsonb_build_object('error','refresh_required');end if;
  else
   if e.cancelled or (p.author_id<>actor and managing is distinct from true) then return jsonb_build_object('error','unavailable');end if;
   if p.revision is distinct from rev then return jsonb_build_object('error','refresh_required');end if;
   update renfo_guilds_private.posts set body=title_,revision=revision+1 where id=iid;
   update renfo_guilds_private.events set festival_id=fid,starts_at=starts,ends_at=ends,timezone=tz,meeting_spot=spot where id=iid;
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
  insert into renfo_guilds_private.rsvps(event_id,user_id,response) values(iid,actor,choice)
  on conflict(event_id,user_id) do update set response=excluded.response;
 else delete from renfo_guilds_private.rsvps r where r.event_id=iid and r.user_id=actor;
 end if;
 insert into renfo_guilds_private.receipts(actor_id,request_id,op,args,guild_id,expires_at) values(actor,rid,'event:'||op,jsonb_build_object('digest',encode(sha256(convert_to(args::text,'UTF8')),'hex')),gid,now()+interval '24 hours');
 return jsonb_build_object('ok',true,'id',iid);
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_guild_event_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_event_command(uuid,text,jsonb) to service_role;
