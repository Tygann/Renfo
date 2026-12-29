-- Member reporting is private, reviewable by existing application administrators.
-- The server-side text filter is a narrow first-line check, not a replacement for reports.
create function renfo_guilds_private.safe_content(value text) returns boolean
language sql immutable security invoker set search_path='' as $$
 select value is not null and regexp_replace(value,E'[\\n\\r\\t]','','g') !~ '[[:cntrl:]]'
 and lower(regexp_replace(value,'[[:space:]]+',' ','g')) !~ '(kill yourself|i (will|am going to|m gonna) (kill|rape|murder) you|send (me )?(child porn|sexual pictures of children))'
$$;
revoke all on function renfo_guilds_private.safe_content(text) from public,anon,authenticated;
grant execute on function renfo_guilds_private.safe_content(text) to service_role;
create table renfo_guilds_private.reports(
 id uuid primary key, reporter_id uuid not null references auth.users(id) on delete cascade,
 guild_id uuid not null references renfo_guilds_private.guilds(id) on delete cascade,
 kind text not null check(kind in ('guild','member','post','comment','event')),
 target_id uuid not null, reason text not null check(reason in ('harassment','objectionable','spam','other')),
 created_at timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','dismissed','removed')),
 -- Only flagged text is retained for moderator evidence; ordinary content
 -- is not duplicated. A pending report retains the original report-time text.
 reported_text text check(char_length(reported_text)<=4000),
 reviewed_at timestamptz, reviewed_by uuid references auth.users(id) on delete set null,
 unique(reporter_id,guild_id,kind,target_id)
);
create index guild_report_queue on renfo_guilds_private.reports(status,created_at,id);
create index guild_report_target on renfo_guilds_private.reports(guild_id,kind,target_id);
create index guild_report_retention on renfo_guilds_private.reports(reviewed_at)
 where status<>'pending' and reported_text is not null;
alter table renfo_guilds_private.reports enable row level security;
revoke all on renfo_guilds_private.reports from public,anon,authenticated;
grant select,insert,update,delete on renfo_guilds_private.reports to service_role;
create function renfo_guilds_private.purge_report_snapshots() returns void
language sql security invoker set search_path='' as $$
 update renfo_guilds_private.reports set reported_text=null
 where status<>'pending' and reported_text is not null and reviewed_at<=now()-interval '30 days'
$$;
revoke all on function renfo_guilds_private.purge_report_snapshots() from public,anon,authenticated;
grant execute on function renfo_guilds_private.purge_report_snapshots() to service_role;
create function renfo_guilds_private.report_target(gid uuid, kind_ text, target uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if kind_='guild' then
  select jsonb_build_object('text',g.name||E'\n'||g.description,'authorId',g.owner_id) into result from renfo_guilds_private.guilds g where g.id=gid and g.id=target;
 elsif kind_='member' then
  select jsonb_build_object('text',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'authorId',m.user_id) into result
  from renfo_guilds_private.members m join public.profiles p on p.id=m.user_id where m.guild_id=gid and m.user_id=target;
 elsif kind_='event' and to_regclass('renfo_guilds_private.events') is not null then
  execute 'select jsonb_build_object(''text'',p.body||chr(10)||''Meeting spot: ''||coalesce(e.meeting_spot,''''),''authorId'',p.author_id)
    from renfo_guilds_private.posts p join renfo_guilds_private.events e on e.id=p.id where p.guild_id=$1 and p.id=$2 and p.kind=''event''' into result using gid,target;
 elsif kind_='post' and to_regclass('renfo_guilds_private.posts') is not null then
  execute 'select jsonb_build_object(''text'',p.body,''authorId'',p.author_id) from renfo_guilds_private.posts p where p.guild_id=$1 and p.id=$2 and p.kind=''post''' into result using gid,target;
 elsif kind_='comment' and to_regclass('renfo_guilds_private.comments') is not null then
  execute 'select jsonb_build_object(''text'',c.body,''authorId'',c.author_id) from renfo_guilds_private.comments c join renfo_guilds_private.posts p on p.id=c.post_id where p.guild_id=$1 and c.id=$2' into result using gid,target;
 end if;
 return result;
end;$$;
revoke all on function renfo_guilds_private.report_target(uuid,text,uuid) from public,anon,authenticated;
grant execute on function renfo_guilds_private.report_target(uuid,text,uuid) to service_role;
create function public.renfo_guild_report_command(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare gid uuid; target uuid; rid uuid; kind_ text; reason_ text; action_ text; report_ renfo_guilds_private.reports%rowtype; result jsonb; content jsonb; attempts integer; authorized boolean; receipt renfo_guilds_private.receipts%rowtype; digest text;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if op='report' then
  gid:=(args->>'guildId')::uuid; target:=(args->>'targetId')::uuid; rid:=(args->>'requestId')::uuid;kind_:=args->>'kind';reason_:=args->>'reason';
  if gid is null or target is null or rid is null or coalesce(kind_,'') not in ('guild','member','post','comment','event') or coalesce(reason_,'') not in ('harassment','objectionable','spam','other') then return jsonb_build_object('error','invalid_request');end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
  perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
  if not exists(select 1 from renfo_guilds_private.members m where m.guild_id=gid and m.user_id=actor) then return jsonb_build_object('error','unavailable');end if;
  digest:=encode(sha256(convert_to(args::text,'UTF8')),'hex');
  delete from renfo_guilds_private.receipts r where r.actor_id=actor and r.expires_at<=now();
  select * into receipt from renfo_guilds_private.receipts r where r.actor_id=actor and r.request_id=rid;
  if found then
    if receipt.op='report' and receipt.args->>'digest'=digest then return jsonb_build_object('ok',true,'id',receipt.args->>'reportId');end if;
    return jsonb_build_object('error','refresh_required');
  end if;
  select * into report_ from renfo_guilds_private.reports r where r.id=rid;
  if found then
    if report_.reporter_id=actor and report_.guild_id=gid and report_.kind=kind_ and report_.target_id=target and report_.reason=reason_ then return jsonb_build_object('ok',true,'id',report_.id);end if;
    return jsonb_build_object('error','refresh_required');
  end if;
  select * into report_ from renfo_guilds_private.reports r where r.reporter_id=actor and r.guild_id=gid and r.kind=kind_ and r.target_id=target;
  if found and report_.status='pending' then
    insert into renfo_guilds_private.receipts(actor_id,request_id,op,args,guild_id,expires_at) values(actor,rid,'report',jsonb_build_object('digest',digest,'reportId',report_.id),gid,now()+interval '24 hours');
    return jsonb_build_object('ok',true,'id',report_.id);
  end if;
  content:=renfo_guilds_private.report_target(gid,kind_,target);
  if content is null or (content->>'authorId')::uuid=actor then return jsonb_build_object('error','unavailable');end if;
  -- Do not reveal hidden target content or reporter information. Reports by a
  -- member who subsequently blocks the target are allowed for safety.
  insert into renfo_guilds_private.quota as q values(actor,1,now()+interval '15 minutes')
  on conflict(actor_id) do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,
  until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
  if attempts>45 then return jsonb_build_object('error','try_later');end if;
  insert into renfo_guilds_private.reports(id,reporter_id,guild_id,kind,target_id,reason,reported_text)
   values(rid,actor,gid,kind_,target,reason_,left(content->>'text',4000))
   on conflict(reporter_id,guild_id,kind,target_id) do update set status='pending',reason=excluded.reason,reported_text=excluded.reported_text,created_at=now(),reviewed_at=null,reviewed_by=null
   returning * into report_;
  insert into renfo_guilds_private.receipts(actor_id,request_id,op,args,guild_id,expires_at) values(actor,rid,'report',jsonb_build_object('digest',digest,'reportId',report_.id),gid,now()+interval '24 hours');
  return jsonb_build_object('ok',true,'id',report_.id);
 end if;
 if op not in ('list','resolve') then return jsonb_build_object('error','invalid_request');end if;
 select exists(select 1 from public.profiles p where p.id=actor and p.role='admin') into authorized;
 if not authorized then return jsonb_build_object('error','not_authorized');end if;
 if op='list' then
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'kind',q.kind,'reason',q.reason,'createdAt',q.created_at,'guildName',q.name,'content',q.reported_text) order by q.created_at,q.id),'[]'::jsonb) into result
  from(select r.id,r.kind,r.reason,r.created_at,g.name,r.reported_text
   from renfo_guilds_private.reports r join renfo_guilds_private.guilds g on g.id=r.guild_id
   where r.status='pending' order by r.created_at,r.id limit 20) q;
  return jsonb_build_object('items',result);
 end if;
 rid:=(args->>'reportId')::uuid;action_:=args->>'action';
 if rid is null or coalesce(action_,'') not in ('dismiss','remove') then return jsonb_build_object('error','invalid_request');end if;
 select * into report_ from renfo_guilds_private.reports r where r.id=rid;
 if not found then return jsonb_build_object('error','unavailable');end if;
 perform pg_advisory_xact_lock(hashtextextended(report_.guild_id::text,32));
 select * into report_ from renfo_guilds_private.reports r where r.id=rid for update;
 if not found then return jsonb_build_object('error','unavailable');end if;
 if not exists(select 1 from public.profiles p where p.id=actor and p.role='admin') then return jsonb_build_object('error','not_authorized');end if;
 if report_.status<>'pending' then
  if (report_.status='dismissed' and action_='dismiss') or (report_.status='removed' and action_='remove') then return jsonb_build_object('ok',true,'id',rid);end if;
  return jsonb_build_object('error','refresh_required');
 end if;
 if action_='remove' then
  if report_.kind='guild' then
   update renfo_guilds_private.guilds set name='Moderated Guild',description='' where id=report_.guild_id;
  elsif report_.kind='member' then
   update renfo_guilds_private.guilds set owner_id=null where id=report_.guild_id and owner_id=report_.target_id;
   delete from renfo_guilds_private.invites where guild_id=report_.guild_id and (target_id=report_.target_id or sender_id=report_.target_id);
   delete from renfo_guilds_private.links where guild_id=report_.guild_id and issuer_id=report_.target_id;
   delete from renfo_guilds_private.members where guild_id=report_.guild_id and user_id=report_.target_id;
  elsif report_.kind in ('post','event') and to_regclass('renfo_guilds_private.posts') is not null then
   execute 'delete from renfo_guilds_private.posts where guild_id=$1 and id=$2 and kind=$3' using report_.guild_id,report_.target_id,report_.kind;
  elsif report_.kind='comment' and to_regclass('renfo_guilds_private.comments') is not null then
   execute 'delete from renfo_guilds_private.comments c using renfo_guilds_private.posts p where c.post_id=p.id and p.guild_id=$1 and c.id=$2' using report_.guild_id,report_.target_id;
  end if;
  update renfo_guilds_private.reports set status='removed',reviewed_at=now(),reviewed_by=actor where guild_id=report_.guild_id and kind=report_.kind and target_id=report_.target_id and status='pending';
 else update renfo_guilds_private.reports set status='dismissed',reviewed_at=now(),reviewed_by=actor where id=rid;end if;
 return jsonb_build_object('ok',true,'id',rid);
exception when invalid_text_representation then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_guild_report_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_report_command(uuid,text,jsonb) to service_role;
