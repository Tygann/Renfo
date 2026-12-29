-- Isolated follow-up to 20261229164100_private_guilds; no public direct table access.
create table renfo_guilds_private.posts(
 id uuid primary key, guild_id uuid not null references renfo_guilds_private.guilds(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(btrim(body)) between 1 and 4000),
 kind text not null default 'post' constraint guild_post_kind check(kind='post'),
 pinned boolean not null default false, created_at timestamptz not null default now(),
 revision integer not null default 1 check(revision>0)
);
create index guild_posts_page on renfo_guilds_private.posts(guild_id,pinned desc,created_at desc,id desc);
create index guild_posts_author on renfo_guilds_private.posts(author_id);
create table renfo_guilds_private.comments(
 id uuid primary key, post_id uuid not null references renfo_guilds_private.posts(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(btrim(body)) between 1 and 2000),
 created_at timestamptz not null default now(), revision integer not null default 1 check(revision>0)
);
create index guild_comments_page on renfo_guilds_private.comments(post_id,created_at,id);
create index guild_comments_author on renfo_guilds_private.comments(author_id);
alter table renfo_guilds_private.posts enable row level security;
alter table renfo_guilds_private.comments enable row level security;
revoke all on renfo_guilds_private.posts,renfo_guilds_private.comments from public,anon,authenticated;
grant select,insert,update,delete on renfo_guilds_private.posts,renfo_guilds_private.comments to service_role;
create function public.renfo_guild_feed_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare gid uuid; iid uuid; pid uuid; managing boolean; member_ boolean; p renfo_guilds_private.posts%rowtype;
 c renfo_guilds_private.comments%rowtype; result jsonb; body_ text; before_id uuid; before_at timestamptz; before_pin boolean; rev integer; rid uuid; receipt renfo_guilds_private.receipts%rowtype; attempts integer;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in'); end if;
 if op not in ('list','comments','create','comment','edit','edit_comment','delete','delete_comment','pin') then return jsonb_build_object('error','invalid_request'); end if;
 gid:=(args->>'guildId')::uuid; iid:=(args->>'itemId')::uuid; pid:=(args->>'postId')::uuid;
 if gid is null then return jsonb_build_object('error','invalid_request'); end if;
 if op not in ('list','comments') then
  perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
  perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
 else perform pg_advisory_xact_lock_shared(hashtextextended(gid::text,32));
 end if;
 select true,(m.admin or g.owner_id=actor) into member_,managing
 from renfo_guilds_private.members m join renfo_guilds_private.guilds g on g.id=m.guild_id where m.guild_id=gid and m.user_id=actor;
 if member_ is distinct from true then return jsonb_build_object('error','unavailable'); end if;
 if op in ('list','comments') then
  before_id:=(args->>'beforeId')::uuid;before_at:=(args->>'beforeAt')::timestamptz;
  if (before_id is null)<>(before_at is null) then return jsonb_build_object('error','invalid_request'); end if;
 end if;
 if op='list' then
  before_pin:=(args->>'beforePinned')::boolean;
  if before_id is not null and before_pin is null then return jsonb_build_object('error','invalid_request'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'authorId',x.author_id,'username',x.username,'body',x.body,'kind',x.kind,'pinned',x.pinned,'createdAt',x.created_at,'revision',x.revision,'canEdit',x.author_id=actor,'canDelete',x.author_id=actor or managing,'canPin',managing) order by x.pinned desc,x.created_at desc,x.id desc),'[]'::jsonb) into result from
  (select pp.*,case when pr.username is null or position('@' in pr.username)>0 or char_length(btrim(pr.username)) not between 1 and 100 then 'Renfo member' else pr.username end username from renfo_guilds_private.posts pp join public.profiles pr on pr.id=pp.author_id
   where pp.guild_id=gid and not renfo_guilds_private.blocked(actor,pp.author_id)
   and (before_id is null or (pp.pinned,pp.created_at,pp.id)<(before_pin,before_at,before_id))
   order by pp.pinned desc,pp.created_at desc,pp.id desc limit 20) x;
  return jsonb_build_object('items',result);
 end if;
 if op in ('comments','comment') then
  select * into p from renfo_guilds_private.posts pp where pp.id=pid and pp.guild_id=gid and not renfo_guilds_private.blocked(actor,pp.author_id);
  if not found then return jsonb_build_object('error','unavailable');end if;
 end if;
 if op='comments' then
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'authorId',x.author_id,'username',x.username,'body',x.body,'createdAt',x.created_at,'revision',x.revision,'canEdit',x.author_id=actor,'canDelete',x.author_id=actor or managing) order by x.created_at desc,x.id desc),'[]'::jsonb) into result
  from (select cc.*,case when pr.username is null or position('@' in pr.username)>0 or char_length(btrim(pr.username)) not between 1 and 100 then 'Renfo member' else pr.username end username from renfo_guilds_private.comments cc join public.profiles pr on pr.id=cc.author_id where cc.post_id=pid and not renfo_guilds_private.blocked(actor,cc.author_id) and (before_id is null or (cc.created_at,cc.id)<(before_at,before_id)) order by cc.created_at desc,cc.id desc limit 20) x;
  return jsonb_build_object('items',result);
 end if;
 if iid is null then return jsonb_build_object('error','invalid_request');end if;
 rid:=(args->>'requestId')::uuid;
 if rid is null then return jsonb_build_object('error','invalid_request');end if;
 delete from renfo_guilds_private.receipts r where r.actor_id=actor and r.expires_at<=now();
 select * into receipt from renfo_guilds_private.receipts r where r.actor_id=actor and r.request_id=rid;
 if found then
  if receipt.op<>'feed:'||op or receipt.args<>jsonb_build_object('digest',encode(sha256(convert_to(args::text,'UTF8')),'hex')) then return jsonb_build_object('error','refresh_required');end if;
  return jsonb_build_object('ok',true,'id',iid);
 end if;
 insert into renfo_guilds_private.quota as q values(actor,1,now()+interval '15 minutes')
 on conflict(actor_id) do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,
 until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
 if attempts>30 and op not in ('delete','delete_comment') then return jsonb_build_object('error','try_later');end if;
 body_:=btrim(args->>'body');rev:=(args->>'revision')::integer;
 if op in ('create','edit','comment','edit_comment') and (body_ is null or char_length(body_) not between 1 and case when op in ('comment','edit_comment') then 2000 else 4000 end) then return jsonb_build_object('error','invalid_request');end if;
 if op in ('create','edit','comment','edit_comment') and not renfo_guilds_private.safe_content(body_) then return jsonb_build_object('error','content_rejected');end if;
 if op='create' then
  insert into renfo_guilds_private.posts(id,guild_id,author_id,body) values(iid,gid,actor,body_) on conflict do nothing;
  if not exists(select 1 from renfo_guilds_private.posts pp where pp.id=iid and pp.guild_id=gid and pp.author_id=actor and pp.body=body_ and pp.kind='post') then return jsonb_build_object('error','refresh_required');end if;
 elsif op='comment' then
  insert into renfo_guilds_private.comments(id,post_id,author_id,body) values(iid,pid,actor,body_) on conflict do nothing;
  if not exists(select 1 from renfo_guilds_private.comments cc where cc.id=iid and cc.post_id=pid and cc.author_id=actor and cc.body=body_) then return jsonb_build_object('error','refresh_required'); end if;
 elsif op in ('edit_comment','delete_comment') then
  select cc.* into c from renfo_guilds_private.comments cc join renfo_guilds_private.posts pp on pp.id=cc.post_id where cc.id=iid and pp.guild_id=gid and not renfo_guilds_private.blocked(actor,cc.author_id) and not renfo_guilds_private.blocked(actor,pp.author_id);
  if not found or (c.author_id<>actor and (op='edit_comment' or managing is distinct from true)) then return jsonb_build_object('error','unavailable');end if;
  if op='delete_comment' then delete from renfo_guilds_private.comments where id=iid;
  elsif c.revision is distinct from rev then return jsonb_build_object('error','refresh_required');
  else update renfo_guilds_private.comments set body=body_,revision=revision+1 where id=iid;end if;
 else
  select * into p from renfo_guilds_private.posts pp where pp.id=iid and pp.guild_id=gid and not renfo_guilds_private.blocked(actor,pp.author_id);
  if not found or p.kind<>'post' then return jsonb_build_object('error','unavailable');end if;
  if op='pin' then
   if managing is distinct from true or jsonb_typeof(args->'pinned') is distinct from 'boolean' then return jsonb_build_object('error','unavailable');end if;
   update renfo_guilds_private.posts set pinned=(args->>'pinned')::boolean,revision=revision+1 where id=iid and pinned is distinct from (args->>'pinned')::boolean;
  elsif op='delete' and (p.author_id=actor or managing) then delete from renfo_guilds_private.posts where id=iid;
  elsif op='edit' and p.author_id=actor then
   if p.revision is distinct from rev then return jsonb_build_object('error','refresh_required');end if;
   update renfo_guilds_private.posts set body=body_,revision=revision+1 where id=iid;
  else return jsonb_build_object('error','unavailable');end if;
 end if;
 insert into renfo_guilds_private.receipts(actor_id,request_id,op,args,guild_id,expires_at) values(actor,rid,'feed:'||op,jsonb_build_object('digest',encode(sha256(convert_to(args::text,'UTF8')),'hex')),gid,now()+interval '24 hours');
 return jsonb_build_object('ok',true,'id',iid);
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_guild_feed_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_feed_command(uuid,text,jsonb) to service_role;
