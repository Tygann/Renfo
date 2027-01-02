-- Private text conversations. The Worker authenticates the actor and this
-- service-role-only RPC rechecks friendship/membership on every operation.
-- Nothing is exposed through client REST, Realtime, public storage or URLs.
create schema renfo_messages_private;
revoke all on schema renfo_messages_private from public,anon,authenticated;
grant usage on schema renfo_messages_private to service_role;

create table renfo_messages_private.threads (
 id uuid primary key default gen_random_uuid(),
 low_id uuid, high_id uuid,
 guild_id uuid references renfo_guilds_private.guilds(id) on delete cascade,
 foreign key(low_id,high_id) references renfo_friends_private.edges(low_id,high_id) on delete cascade,
 check ((guild_id is not null and low_id is null and high_id is null)
      or (guild_id is null and low_id is not null and high_id is not null and low_id<high_id)),
 unique(low_id,high_id), unique(guild_id)
);
create table renfo_messages_private.messages (
 id uuid primary key, thread_id uuid not null references renfo_messages_private.threads(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 body text, sent_at timestamptz not null default clock_timestamp(),
 check(body is null or char_length(body) between 1 and 2000)
);
-- A null body is a moderation tombstone; the immutable message ID prevents
-- a previously accepted retry from resurrecting removed content.
create index messages_page on renfo_messages_private.messages(thread_id,sent_at desc,id desc) where body is not null;
create index messages_author on renfo_messages_private.messages(author_id);
create table renfo_messages_private.preferences (
 thread_id uuid not null references renfo_messages_private.threads(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 muted boolean not null default false, seen_at timestamptz, seen_id uuid,
 primary key(thread_id,user_id),
 check ((seen_at is null)=(seen_id is null))
);
create index message_preferences_user on renfo_messages_private.preferences(user_id);
create table renfo_messages_private.quota (
 actor_id uuid not null references auth.users(id) on delete cascade, kind text not null,
 attempts integer not null, until_at timestamptz not null, primary key(actor_id,kind)
);
create index message_quota_expiry on renfo_messages_private.quota(until_at);
-- Moderators see only text deliberately reported, not entire conversations.
-- A report survives friendship revocation, but either account deletion
-- removes its personal snapshot (consistent with social account deletion).
create table renfo_messages_private.reports (
 id uuid primary key, reporter_id uuid not null references auth.users(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade, message_id uuid not null,
 kind text not null check(kind in ('friend','guild')),
 reason text not null check(reason in ('harassment','objectionable','spam','other')),
 reported_text text check(char_length(reported_text)<=2000),
 created_at timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','dismissed','removed')),
 reviewed_at timestamptz, reviewed_by uuid references auth.users(id) on delete set null,
 unique(reporter_id,message_id)
);
create index message_report_queue on renfo_messages_private.reports(status,created_at,id);
create index message_report_author on renfo_messages_private.reports(author_id);
create index message_report_retention on renfo_messages_private.reports(reviewed_at) where status<>'pending' and reported_text is not null;

alter table renfo_messages_private.threads enable row level security;
alter table renfo_messages_private.messages enable row level security;
alter table renfo_messages_private.preferences enable row level security;
alter table renfo_messages_private.quota enable row level security;
alter table renfo_messages_private.reports enable row level security;
revoke all on all tables in schema renfo_messages_private from public,anon,authenticated;
grant select,insert,update,delete on all tables in schema renfo_messages_private to service_role;

-- Guild removal also discards user-specific unread and notification state.
-- Leaving does not expose the guild's other messages; a fresh join sees only
-- messages after its new joined_at. The user's own deletion cascades content.
create function renfo_messages_private.revoke_guild_preference() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 delete from renfo_messages_private.preferences p using renfo_messages_private.threads t
 where t.guild_id=old.guild_id and p.thread_id=t.id and p.user_id=old.user_id;
 return old;
end;$$;
revoke all on function renfo_messages_private.revoke_guild_preference() from public,anon,authenticated;
grant execute on function renfo_messages_private.revoke_guild_preference() to service_role;
create trigger revoke_message_preferences after delete on renfo_guilds_private.members
 for each row execute function renfo_messages_private.revoke_guild_preference();

-- Defensive revocation even if a future social workflow inserts a block
-- without removing its accepted edge. This permanently clears DM history.
create function renfo_messages_private.revoke_blocked_thread() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 delete from renfo_messages_private.threads where low_id=least(new.actor,new.target) and high_id=greatest(new.actor,new.target);
 return new;
end;$$;
revoke all on function renfo_messages_private.revoke_blocked_thread() from public,anon,authenticated;
grant execute on function renfo_messages_private.revoke_blocked_thread() to service_role;
create trigger revoke_blocked_message_thread after insert on renfo_friends_private.blocks
 for each row execute function renfo_messages_private.revoke_blocked_thread();

create function renfo_messages_private.purge() returns void
language sql security invoker set search_path='' as $$
 delete from renfo_messages_private.quota where until_at<=now();
 update renfo_messages_private.reports set reported_text=null
 where status<>'pending' and reported_text is not null and reviewed_at<=now()-interval '30 days';
$$;
revoke all on function renfo_messages_private.purge() from public,anon,authenticated;
grant execute on function renfo_messages_private.purge() to service_role;
create function public.renfo_purge_messages() returns void
language sql security invoker set search_path='' as $$
 select renfo_messages_private.purge();
$$;
revoke all on function public.renfo_purge_messages() from public,anon,authenticated;
grant execute on function public.renfo_purge_messages() to service_role;

create function renfo_messages_private.visible(tid uuid, actor uuid, joined timestamptz)
returns setof renfo_messages_private.messages language sql stable security invoker set search_path='' as $$
 select m.* from renfo_messages_private.messages m
 where m.thread_id=tid and m.body is not null and m.sent_at>=joined
 and renfo_friends_private.account_active(m.author_id) and not renfo_guilds_private.blocked(actor,m.author_id)
$$;
revoke all on function renfo_messages_private.visible(uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function renfo_messages_private.visible(uuid,uuid,timestamptz) to service_role;

create function public.renfo_message_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
<<cmd>>
declare kind_ text; target uuid; mid uuid; tid uuid; lo uuid; hi uuid; joined timestamptz;
  pref renfo_messages_private.preferences%rowtype; msg renfo_messages_private.messages%rowtype;
  report_ renfo_messages_private.reports%rowtype; reason_ text; body_ text; result jsonb;
  attempts int; before_id uuid; before_at timestamptz; more boolean; action_ text;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if op in ('reports','resolve') then
   if not exists(select 1 from public.profiles p where p.id=actor and p.role='admin') then return jsonb_build_object('error','not_authorized');end if;
   if op='reports' then
     select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'kind',r.kind,'reason',r.reason,'createdAt',r.created_at,'content',r.reported_text) order by r.created_at,r.id),'[]'::jsonb)
       into result from(select * from renfo_messages_private.reports where status='pending' order by created_at,id limit 20) r;
     return jsonb_build_object('items',result);
   end if;
   mid:=(args->>'reportId')::uuid;action_:=args->>'action';
   if mid is null or coalesce(action_,'') not in ('dismiss','remove') then return jsonb_build_object('error','invalid_request');end if;
   select * into report_ from renfo_messages_private.reports r where r.id=mid for update;
   if not found then return jsonb_build_object('error','unavailable');end if;
   if report_.status<>'pending' then
     if (action_='dismiss' and report_.status='dismissed') or (action_='remove' and report_.status='removed') then
       return jsonb_build_object('ok',true,'id',mid);
     end if;
     return jsonb_build_object('error','refresh_required');
   end if;
   if action_='remove' then
     update renfo_messages_private.messages m set body=null where m.id=report_.message_id and m.author_id=report_.author_id;
     update renfo_messages_private.reports r set status='removed',reviewed_at=now(),reviewed_by=actor where r.message_id=report_.message_id and r.author_id=report_.author_id and r.status='pending';
   else update renfo_messages_private.reports r set status='dismissed',reviewed_at=now(),reviewed_by=actor where r.id=mid;end if;
   return jsonb_build_object('ok',true,'id',mid);
 end if;
 -- Bound polling, cursor reads and preference writes independently of sends.
 if op in ('inbox','list','read','mute') then
   insert into renfo_messages_private.quota as q values(actor,'read',1,now()+interval '1 minute') on conflict(actor_id,kind)
     do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,
       until_at=case when q.until_at<=now() then now()+interval '1 minute' else q.until_at end returning q.attempts into attempts;
   if attempts>120 then return jsonb_build_object('error','try_later');end if;
 end if;
 if op='inbox' then
   before_id:=(args->>'beforeId')::uuid;before_at:=(args->>'beforeAt')::timestamptz;
   if (before_id is null)<>(before_at is null) then return jsonb_build_object('error','invalid_request');end if;
   with eligible as (
     select t.id,case when t.guild_id is not null then 'guild' else 'friend' end kind,
       coalesce(t.guild_id,case when t.low_id=actor then t.high_id else t.low_id end) target,
       case when t.guild_id is not null then g.name else
         case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end end title,
       coalesce(gm.joined_at,'-infinity'::timestamptz) joined
     from renfo_messages_private.threads t
     left join renfo_guilds_private.members gm on gm.guild_id=t.guild_id and gm.user_id=actor
     left join renfo_guilds_private.guilds g on g.id=t.guild_id
     left join renfo_friends_private.edges e on e.low_id=t.low_id and e.high_id=t.high_id
     left join public.profiles p on p.id=case when t.low_id=actor then t.high_id else t.low_id end
     where (t.guild_id is not null and gm.user_id=actor)
       or (t.guild_id is null and (t.low_id=actor or t.high_id=actor) and e.accepted
         and renfo_friends_private.account_active(p.id) and not renfo_guilds_private.blocked(actor,p.id))
   ), page as (
     select e.id,e.kind,e.target,e.title,last.sent_at,coalesce(pr.muted,false) muted,
       exists(select 1 from renfo_messages_private.visible(e.id,actor,e.joined) v where v.author_id<>actor and
        (pr.seen_at is null or (v.sent_at,v.id)>(pr.seen_at,pr.seen_id))) unread
     from eligible e
     join lateral(select v.sent_at from renfo_messages_private.visible(e.id,actor,e.joined) v order by v.sent_at desc,v.id desc limit 1) last on true
     left join renfo_messages_private.preferences pr on pr.thread_id=e.id and pr.user_id=actor
     where before_at is null or (last.sent_at,e.id)<(before_at,before_id)
     order by last.sent_at desc,e.id desc limit 31
   )
   select coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'kind',q.kind,'targetId',q.target,'title',q.title,'latestAt',q.sent_at,'muted',q.muted,'unread',q.unread)
     order by q.sent_at desc,q.id desc) from(select * from page order by sent_at desc,id desc limit 30) q),'[]'::jsonb),(select count(*)>30 from page)
     into result,more;
   return jsonb_build_object('items',result,'hasMore',more);
 end if;
 if op not in ('list','send','mute','read','report') then return jsonb_build_object('error','invalid_request');end if;
 kind_:=args->>'kind';target:=(args->>'targetId')::uuid;
 if coalesce(kind_,'') not in ('friend','guild') or target is null then return jsonb_build_object('error','invalid_request');end if;
 -- Same pair/guild locks as the membership-changing operations: a revoke or
 -- send serializes and authorization is checked only after taking the lock.
 if op in ('send','report') then perform pg_advisory_xact_lock(hashtextextended(actor::text,62));end if;
 if kind_='friend' then
   if target=actor then return jsonb_build_object('error','unavailable');end if;
   lo:=least(actor,target);hi:=greatest(actor,target);
   perform pg_advisory_xact_lock(hashtextextended(lo::text||':'||hi::text,4));
   if not renfo_friends_private.account_active(target) or renfo_guilds_private.blocked(actor,target)
      or not exists(select 1 from renfo_friends_private.edges e where e.low_id=lo and e.high_id=hi and e.accepted) then
      return jsonb_build_object('error','unavailable');
   end if;
   joined:='-infinity'::timestamptz;
   if op in ('send','mute') then
      insert into renfo_messages_private.threads(low_id,high_id) values(lo,hi) on conflict(low_id,high_id) do nothing;
   end if;
   select t.id into tid from renfo_messages_private.threads t where t.low_id=lo and t.high_id=hi;
 else
   perform pg_advisory_xact_lock(hashtextextended(target::text,32));
   select m.joined_at into joined from renfo_guilds_private.members m where m.guild_id=target and m.user_id=actor;
   if joined is null then return jsonb_build_object('error','unavailable');end if;
   if op in ('send','mute') then
      insert into renfo_messages_private.threads(guild_id) values(target) on conflict(guild_id) do nothing;
   end if;
   select t.id into tid from renfo_messages_private.threads t where t.guild_id=target;
 end if;
 if op='list' then
   before_id:=(args->>'beforeId')::uuid;before_at:=(args->>'beforeAt')::timestamptz;
   if (before_id is null)<>(before_at is null) then return jsonb_build_object('error','invalid_request');end if;
   select * into pref from renfo_messages_private.preferences p where p.thread_id=tid and p.user_id=actor;
   with page as (
     select v.*,case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end username
     from renfo_messages_private.visible(tid,actor,joined) v left join public.profiles p on p.id=v.author_id
     where before_at is null or (v.sent_at,v.id)<(before_at,before_id)
     order by v.sent_at desc,v.id desc limit 31
   )
   select coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'authorId',q.author_id,'username',q.username,'body',q.body,'sentAt',q.sent_at,'mine',q.author_id=actor) order by q.sent_at desc,q.id desc)
      from(select * from page order by sent_at desc,id desc limit 30) q),'[]'::jsonb),(select count(*)>30 from page)
      into result,more;
   return jsonb_build_object('items',result,'hasMore',more,'muted',coalesce(pref.muted,false),
     'unread',exists(select 1 from renfo_messages_private.visible(tid,actor,joined) v where v.author_id<>actor and
       (pref.seen_at is null or (v.sent_at,v.id)>(pref.seen_at,pref.seen_id))));
 end if;
 if tid is null then return jsonb_build_object('error','unavailable');end if;
 if op='mute' then
   if jsonb_typeof(args->'muted') is distinct from 'boolean' then return jsonb_build_object('error','invalid_request');end if;
   insert into renfo_messages_private.preferences(thread_id,user_id,muted)
      values(tid,actor,(args->>'muted')::boolean) on conflict(thread_id,user_id) do update set muted=excluded.muted;
   return jsonb_build_object('ok',true,'muted',(args->>'muted')::boolean);
 end if;
 mid:=(args->>'messageId')::uuid;
 if mid is null then return jsonb_build_object('error','invalid_request');end if;
 if op='send' then
   body_:=trim(args->>'body');
   if jsonb_typeof(args->'body') is distinct from 'string' or body_ is null or char_length(body_) not between 1 and 2000 then return jsonb_build_object('error','invalid_request');end if;
   if not renfo_guilds_private.safe_content(body_) then return jsonb_build_object('error','content_rejected');end if;
   select * into msg from renfo_messages_private.messages m where m.id=mid;
   if found then
     if msg.thread_id=tid and msg.author_id=actor and msg.body=body_ then return jsonb_build_object('ok',true,'id',mid);end if;
     return jsonb_build_object('error','refresh_required');
   end if;
   insert into renfo_messages_private.quota as q values(actor,'send',1,now()+interval '1 minute') on conflict(actor_id,kind)
     do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,
       until_at=case when q.until_at<=now() then now()+interval '1 minute' else q.until_at end returning q.attempts into attempts;
   if attempts>30 then return jsonb_build_object('error','try_later');end if;
   insert into renfo_messages_private.messages(id,thread_id,author_id,body) values(mid,tid,actor,body_);
   return jsonb_build_object('ok',true,'id',mid);
 end if;
 select * into msg from renfo_messages_private.visible(tid,actor,joined) v where v.id=mid;
 if not found then return jsonb_build_object('error','unavailable');end if;
 if op='read' then
   insert into renfo_messages_private.preferences as p(thread_id,user_id,seen_at,seen_id) values(tid,actor,msg.sent_at,msg.id)
     on conflict(thread_id,user_id) do update set seen_at=excluded.seen_at,seen_id=excluded.seen_id
       where p.seen_at is null or (p.seen_at,p.seen_id)<(excluded.seen_at,excluded.seen_id);
   return jsonb_build_object('ok',true,'id',mid);
 end if;
 reason_:=args->>'reason';
 if msg.author_id=actor or coalesce(reason_,'') not in ('harassment','objectionable','spam','other') then return jsonb_build_object('error','invalid_request');end if;
 select * into report_ from renfo_messages_private.reports r where r.reporter_id=actor and r.message_id=mid;
 if found then return jsonb_build_object('ok',true,'id',report_.id);end if;
 insert into renfo_messages_private.quota as q values(actor,'report',1,now()+interval '15 minutes') on conflict(actor_id,kind)
   do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,
     until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
 if attempts>20 then return jsonb_build_object('error','try_later');end if;
 insert into renfo_messages_private.reports(id,reporter_id,author_id,message_id,kind,reason,reported_text)
   values(gen_random_uuid(),actor,msg.author_id,mid,kind_,reason_,msg.body) returning * into report_;
 return jsonb_build_object('ok',true,'id',report_.id);
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
 return jsonb_build_object('error','invalid_request');
when unique_violation then return jsonb_build_object('error','refresh_required');
end;$$;
revoke all on function public.renfo_message_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_message_command(uuid,text,jsonb) to service_role;
