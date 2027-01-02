-- One optional photo per captioned Guild feed post. Private R2 objects are
-- addressed only by random server tokens. Membership/post/account deletion
-- immediately removes access and queues durable deletion of object bytes.
create table renfo_guilds_private.photos (
 id uuid primary key, guild_id uuid not null, uploader_id uuid not null,
 post_id uuid unique, object_token uuid unique not null default gen_random_uuid(),
 input_digest text not null check(input_digest ~ '^[a-f0-9]{64}$'),
 ready boolean not null default false, byte_size integer not null default 2097152 check(byte_size between 1 and 2097152),
 expires_at timestamptz not null default now()+interval '1 hour',
 check(ready or post_id is null),
 foreign key(post_id,guild_id) references renfo_guilds_private.posts(id,guild_id) on delete cascade,
 foreign key(guild_id,uploader_id) references renfo_guilds_private.members(guild_id,user_id) on delete cascade
);
create index guild_photos_member on renfo_guilds_private.photos(guild_id,uploader_id);
create index guild_photos_expiry on renfo_guilds_private.photos(expires_at) where post_id is null;
create table renfo_guilds_private.photo_deletions(
 object_token uuid primary key, byte_size integer not null, not_before timestamptz not null
);
create index guild_photo_deletions_due on renfo_guilds_private.photo_deletions(not_before);
create table renfo_guilds_private.photo_month_budget(month date primary key,attempts integer not null default 0);
create table renfo_guilds_private.photo_daily_quota(
 user_id uuid not null references auth.users(id) on delete cascade, day date not null, attempts integer not null default 0,
 primary key(user_id,day)
);
alter table renfo_guilds_private.photos enable row level security;
alter table renfo_guilds_private.photo_deletions enable row level security;
alter table renfo_guilds_private.photo_month_budget enable row level security;
alter table renfo_guilds_private.photo_daily_quota enable row level security;
revoke all on renfo_guilds_private.photos,renfo_guilds_private.photo_deletions,renfo_guilds_private.photo_month_budget,renfo_guilds_private.photo_daily_quota from public,anon,authenticated;
grant select,insert,update,delete on renfo_guilds_private.photos,renfo_guilds_private.photo_deletions,renfo_guilds_private.photo_month_budget,renfo_guilds_private.photo_daily_quota to service_role;
-- The private trigger also runs for auth-admin FK cascades when deleting an
-- account. It needs only the definer's fixed enqueue operation, accepts no
-- caller arguments, and remains inaccessible to client roles.
create function renfo_guilds_private.queue_photo_deletion() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 -- Wait longer than an interrupted upload request before deleting its
 -- random object key. An old request cannot reuse a replacement token.
 insert into renfo_guilds_private.photo_deletions values(old.object_token,old.byte_size,now()+interval '1 hour')
 on conflict(object_token) do nothing;
 return old;
end;$$;
revoke all on function renfo_guilds_private.queue_photo_deletion() from public,anon,authenticated;
grant execute on function renfo_guilds_private.queue_photo_deletion() to service_role;
create trigger guild_photo_delete after delete on renfo_guilds_private.photos
 for each row execute function renfo_guilds_private.queue_photo_deletion();

create function public.renfo_guild_photo_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare gid uuid; iid uuid; token_ uuid; digest_ text; size_ integer;
 p renfo_guilds_private.photos%rowtype; attempts integer; month_ date; day_ date;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if op not in ('reserve','finalize','cancel','read','read_report') then return jsonb_build_object('error','invalid_request');end if;
 if op='read_report' then
  if not exists(select 1 from public.profiles pr where pr.id=actor and pr.role='admin') then return jsonb_build_object('error','unavailable');end if;
  iid:=(args->>'reportId')::uuid;
  select ph.* into p from renfo_guilds_private.reports r join renfo_guilds_private.photos ph on ph.post_id=r.target_id and ph.guild_id=r.guild_id
   where r.id=iid and r.kind='post' and r.status='pending' and ph.ready;
  if not found then return jsonb_build_object('error','unavailable');end if;
  return jsonb_build_object('storageToken',p.object_token,'byteSize',p.byte_size);
 end if;
 iid:=(args->>'photoId')::uuid;
 if iid is null then return jsonb_build_object('error','invalid_request');end if;
 if op='read' then
  select ph.guild_id into gid from renfo_guilds_private.photos ph where ph.id=iid and ph.ready and ph.post_id is not null;
  if not found then return jsonb_build_object('error','unavailable');end if;
  perform pg_advisory_xact_lock_shared(hashtextextended(gid::text,32));
  select ph.* into p from renfo_guilds_private.photos ph join renfo_guilds_private.posts pp on pp.id=ph.post_id and pp.guild_id=gid
   where ph.id=iid and ph.guild_id=gid and ph.ready and renfo_friends_private.account_active(ph.uploader_id)
     and not renfo_guilds_private.blocked(actor,pp.author_id)
     and exists(select 1 from renfo_guilds_private.members m where m.guild_id=gid and m.user_id=actor);
  if not found then return jsonb_build_object('error','unavailable');end if;
  return jsonb_build_object('storageToken',p.object_token,'byteSize',p.byte_size);
 end if;
 gid:=(args->>'guildId')::uuid;
 if gid is null then return jsonb_build_object('error','invalid_request');end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
 perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
 if not exists(select 1 from renfo_guilds_private.members m where m.guild_id=gid and m.user_id=actor) then return jsonb_build_object('error','unavailable');end if;
 select * into p from renfo_guilds_private.photos ph where ph.id=iid for update;
 if op='cancel' then
  if p.id is null then return jsonb_build_object('ok',true,'id',iid);end if;
  if p.guild_id<>gid or p.uploader_id<>actor or p.post_id is not null then return jsonb_build_object('error','unavailable');end if;
  delete from renfo_guilds_private.photos ph where ph.id=iid;
  return jsonb_build_object('ok',true,'id',iid);
 elsif op='finalize' then
  token_:=(args->>'storageToken')::uuid;size_:=(args->>'byteSize')::integer;
  if token_ is null or size_ is null or size_ not between 1 and 2097152 then return jsonb_build_object('error','invalid_request');end if;
  if p.id is null or p.guild_id<>gid or p.uploader_id<>actor or p.object_token<>token_ or
    (p.post_id is null and p.expires_at<=now()) then return jsonb_build_object('error','unavailable');end if;
  if p.ready and p.byte_size<>size_ then return jsonb_build_object('error','refresh_required');end if;
  update renfo_guilds_private.photos ph set ready=true,byte_size=size_ where ph.id=iid;
  return jsonb_build_object('ok',true,'id',iid);
 end if;
 digest_:=args->>'inputDigest';
 if digest_ is null or digest_ !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error','invalid_request');end if;
 if p.id is not null then
  if p.guild_id<>gid or p.uploader_id<>actor or p.input_digest<>digest_ or
    (p.post_id is null and p.expires_at<=now()) then return jsonb_build_object('error','refresh_required');end if;
  return jsonb_build_object('storageToken',p.object_token,'ready',p.ready);
 end if;
 -- A service-wide conservative cap reserves capacity before expensive media
 -- processing. These limits apply equally to all production accounts.
 perform pg_advisory_xact_lock(hashtextextended('renfo-guild-photos',63));
 if (select coalesce(sum(ph.byte_size),0) from renfo_guilds_private.photos ph)+
    (select coalesce(sum(d.byte_size),0) from renfo_guilds_private.photo_deletions d)+2097152>536870912
    then return jsonb_build_object('error','storage_limit');end if;
 month_:=date_trunc('month',now() at time zone 'UTC')::date;day_:=(now() at time zone 'UTC')::date;
 insert into renfo_guilds_private.photo_month_budget(month,attempts) values(month_,0) on conflict do nothing;
 insert into renfo_guilds_private.photo_daily_quota(user_id,day,attempts) values(actor,day_,0) on conflict do nothing;
 select q.attempts into attempts from renfo_guilds_private.photo_daily_quota q where q.user_id=actor and q.day=day_;
 if attempts>=20 then return jsonb_build_object('error','try_later');end if;
 select m.attempts into attempts from renfo_guilds_private.photo_month_budget m where m.month=month_;
 if attempts>=500 then return jsonb_build_object('error','storage_limit');end if;
 update renfo_guilds_private.photo_daily_quota q set attempts=q.attempts+1 where q.user_id=actor and q.day=day_;
 update renfo_guilds_private.photo_month_budget m set attempts=m.attempts+1 where m.month=month_;
 insert into renfo_guilds_private.photos(id,guild_id,uploader_id,input_digest) values(iid,gid,actor,digest_) returning * into p;
 return jsonb_build_object('storageToken',p.object_token,'ready',false);
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_guild_photo_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_photo_command(uuid,text,jsonb) to service_role;

create function public.renfo_guild_feed_photos(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb; enriched jsonb; gid uuid; iid uuid; photo_ uuid; p renfo_guilds_private.photos%rowtype;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if op not in ('list','create') then return jsonb_build_object('error','invalid_request');end if;
 if op='list' then
  result:=public.renfo_guild_feed_reactions(actor,'list',args);
  if result ? 'error' then return result;end if;
  select coalesce(jsonb_agg(case when ph.id is null then item else item||jsonb_build_object('photoId',ph.id) end order by ordinal),'[]'::jsonb) into enriched
   from jsonb_array_elements(result->'items') with ordinality x(item,ordinal)
   left join renfo_guilds_private.photos ph on ph.post_id=(item->>'id')::uuid and ph.ready;
  return jsonb_build_object('items',enriched);
 end if;
 gid:=(args->>'guildId')::uuid;iid:=(args->>'itemId')::uuid;photo_:=(args->>'photoId')::uuid;
 if gid is null or iid is null or photo_ is null then return jsonb_build_object('error','invalid_request');end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
 perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
 select * into p from renfo_guilds_private.photos ph where ph.id=photo_ and ph.guild_id=gid and ph.uploader_id=actor and ph.ready for update;
 if not found or (p.post_id is not null and p.post_id<>iid) or (p.post_id is null and p.expires_at<=now()) then
  return jsonb_build_object('error','unavailable');end if;
 -- Base command checks membership, moderation, caption and request digest.
 -- The photo ID stays in the same digest and attachment happens atomically.
 result:=public.renfo_guild_feed_command(actor,'create',args);
 if result ? 'error' then return result;end if;
 if not exists(select 1 from renfo_guilds_private.posts pp where pp.id=iid and pp.guild_id=gid and pp.author_id=actor and pp.kind='post') then
  return jsonb_build_object('error','unavailable');end if;
 update renfo_guilds_private.photos ph set post_id=iid where ph.id=photo_;
 return result;
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_guild_feed_photos(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_feed_photos(uuid,text,jsonb) to service_role;

create function public.renfo_guild_photo_cleanup(op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb; token_ uuid;
begin
 if op='list' then
  delete from renfo_guilds_private.photos p where p.id in(select q.id from renfo_guilds_private.photos q
   where q.post_id is null and q.expires_at<=now() order by q.expires_at limit 100 for update skip locked);
  delete from renfo_guilds_private.photo_daily_quota q where q.day<(now() at time zone 'UTC')::date-30;
  delete from renfo_guilds_private.photo_month_budget m where m.month<date_trunc('month',now() at time zone 'UTC')::date-90;
  select coalesce(jsonb_agg(q.object_token),'[]'::jsonb) into result
   from(select d.object_token from renfo_guilds_private.photo_deletions d where d.not_before<=now() order by d.not_before limit 100)q;
  return jsonb_build_object('tokens',result);
 elsif op='ack' then
  token_:=(args->>'storageToken')::uuid;
  if token_ is null then return jsonb_build_object('error','invalid_request');end if;
  delete from renfo_guilds_private.photo_deletions d where d.object_token=token_ and d.not_before<=now();
  return jsonb_build_object('ok',true);
 end if;
 return jsonb_build_object('error','invalid_request');
exception when invalid_text_representation then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_guild_photo_cleanup(text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_photo_cleanup(text,jsonb) to service_role;
