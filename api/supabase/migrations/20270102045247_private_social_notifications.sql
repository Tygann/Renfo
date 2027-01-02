-- Optional generic APNs activity alerts. No client grants, public roster,
-- message text, location, provider credential, or APNs payload in this schema.
-- The delivery Worker is separately gated; this migration alone sends nothing.
create schema renfo_notifications_private;
revoke all on schema renfo_notifications_private from public,anon,authenticated;
grant usage on schema renfo_notifications_private to service_role;

create table renfo_notifications_private.installations (
 id uuid primary key,
 proof_hash text not null check(char_length(proof_hash)=64),
 generation integer not null check(generation>0),
 owner_id uuid references auth.users(id) on delete cascade,
 device_token text,
 environment text check(environment in ('development','production')),
 direct_messages boolean not null default false,
 guild_messages boolean not null default false,
 announcements boolean not null default false,
 lease_until timestamptz,
 updated_at timestamptz not null default now(),
 unique(environment,device_token),
 check((owner_id is null and device_token is null and environment is null and lease_until is null
   and not direct_messages and not guild_messages and not announcements)
   or (owner_id is not null and device_token is not null and environment is not null and lease_until is not null
    and (direct_messages or guild_messages or announcements)
    and char_length(device_token) between 32 and 512 and char_length(device_token)%2=0 and device_token ~ '^[0-9a-f]+$'))
);
create index notification_install_owner on renfo_notifications_private.installations(owner_id);
create index notification_install_lease on renfo_notifications_private.installations(lease_until);
create table renfo_notifications_private.registration_quota (
 actor_id uuid primary key references auth.users(id) on delete cascade, attempts int not null, until_at timestamptz not null
);
create table renfo_notifications_private.announcement_events (
 post_id uuid primary key references renfo_guilds_private.posts(id) on delete cascade
);
create table renfo_notifications_private.outbox (
 id uuid primary key default gen_random_uuid(),
 installation_id uuid not null references renfo_notifications_private.installations(id) on delete cascade,
 generation integer not null,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 topic text not null check(topic in ('direct_message','guild_message','guild_announcement')),
 scope_id uuid not null, event_id uuid not null,
 created_at timestamptz not null default now(), expires_at timestamptz not null default(now()+interval '30 minutes'),
 next_attempt timestamptz not null default now(), attempts int not null default 0,
 status text not null default 'pending' check(status in ('pending','claimed','sending','sent','discarded')),
 claim_id uuid, claim_until timestamptz,
 unique(installation_id,topic,event_id)
);
create index notification_outbox_due on renfo_notifications_private.outbox(next_attempt,created_at,id)
 where status in ('pending','claimed');
create index notification_outbox_expiry on renfo_notifications_private.outbox(expires_at);
create index notification_outbox_recipient on renfo_notifications_private.outbox(recipient_id);
create index notification_outbox_sender on renfo_notifications_private.outbox(sender_id);

alter table renfo_notifications_private.installations enable row level security;
alter table renfo_notifications_private.registration_quota enable row level security;
alter table renfo_notifications_private.announcement_events enable row level security;
alter table renfo_notifications_private.outbox enable row level security;
revoke all on all tables in schema renfo_notifications_private from public,anon,authenticated;
grant select,insert,update,delete on all tables in schema renfo_notifications_private to service_role;

-- Eligibility is checked during enqueue, and again after claim immediately
-- before a provider request. Delivery is best effort; revocation cannot recall
-- an already delivered OS alert, so the payload has no identifying details.
create function renfo_notifications_private.eligible(installation uuid,revision integer,recipient uuid,sender uuid,topic_ text,scope_ uuid,event_ uuid)
returns boolean language plpgsql stable security invoker set search_path='' as $$
declare d renfo_notifications_private.installations%rowtype; t renfo_messages_private.threads%rowtype;
 m renfo_messages_private.messages%rowtype; p renfo_guilds_private.posts%rowtype;
 joined timestamptz;
begin
 select * into d from renfo_notifications_private.installations i where i.id=installation and i.generation=revision and i.owner_id=recipient and i.lease_until>now();
 if not found or recipient=sender or not renfo_friends_private.account_active(recipient)
  or not renfo_friends_private.account_active(sender) or renfo_guilds_private.blocked(recipient,sender) then return false;end if;
 if topic_ in ('direct_message','guild_message') then
  if (topic_='direct_message' and not d.direct_messages) or (topic_='guild_message' and not d.guild_messages) then return false;end if;
  select * into m from renfo_messages_private.messages x where x.id=event_ and x.thread_id=scope_ and x.author_id=sender and x.body is not null;
  if not found then return false;end if;
  select * into t from renfo_messages_private.threads x where x.id=scope_;
  if not found then return false;end if;
  if exists(select 1 from renfo_messages_private.preferences x where x.thread_id=t.id and x.user_id=recipient
       and (x.muted or (x.seen_at,x.seen_id)>=(m.sent_at,m.id))) then return false;end if;
  if topic_='direct_message' then
    return t.guild_id is null and t.low_id=least(recipient,sender) and t.high_id=greatest(recipient,sender)
     and exists(select 1 from renfo_friends_private.edges e where e.low_id=t.low_id and e.high_id=t.high_id and e.accepted);
  end if;
  if t.guild_id is null then return false;end if;
  select x.joined_at into joined from renfo_guilds_private.members x where x.guild_id=t.guild_id and x.user_id=recipient;
  return joined is not null and joined<=m.sent_at and exists(select 1 from renfo_guilds_private.members x where x.guild_id=t.guild_id and x.user_id=sender);
 elsif topic_='guild_announcement' then
  if not d.announcements or to_regclass('renfo_guilds_private.announcement_preferences') is null then return false;end if;
  select * into p from renfo_guilds_private.posts x where x.id=event_ and x.guild_id=scope_ and x.author_id=sender and x.kind='post' and x.pinned;
  if not found then return false;end if;
  -- The preference migration is separate; if absent, announcements cannot
  -- enqueue or deliver. No preference row is created by this function.
  return exists(select 1 from renfo_guilds_private.announcement_preferences x
    join renfo_guilds_private.members y on y.guild_id=x.guild_id and y.user_id=x.user_id
    where x.guild_id=scope_ and x.user_id=recipient and x.enabled)
    and exists(select 1 from renfo_guilds_private.members x where x.guild_id=scope_ and x.user_id=sender);
 end if;
 return false;
end;$$;
revoke all on function renfo_notifications_private.eligible(uuid,integer,uuid,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function renfo_notifications_private.eligible(uuid,integer,uuid,uuid,text,uuid,uuid) to service_role;

create function renfo_notifications_private.enqueue_message() returns trigger
language plpgsql security invoker set search_path='' as $$
declare t renfo_messages_private.threads%rowtype;
begin
 if new.body is null then return new;end if;
 select * into t from renfo_messages_private.threads x where x.id=new.thread_id;
 if t.guild_id is null then
  insert into renfo_notifications_private.outbox(installation_id,generation,recipient_id,sender_id,topic,scope_id,event_id)
   select d.id,d.generation,d.owner_id,new.author_id,'direct_message',t.id,new.id
   from renfo_notifications_private.installations d where d.owner_id=case when t.low_id=new.author_id then t.high_id else t.low_id end
   and renfo_notifications_private.eligible(d.id,d.generation,d.owner_id,new.author_id,'direct_message',t.id,new.id)
   on conflict(installation_id,topic,event_id) do nothing;
 else
  insert into renfo_notifications_private.outbox(installation_id,generation,recipient_id,sender_id,topic,scope_id,event_id)
   select d.id,d.generation,d.owner_id,new.author_id,'guild_message',t.id,new.id
   from renfo_guilds_private.members m join renfo_notifications_private.installations d on d.owner_id=m.user_id where m.guild_id=t.guild_id
   and renfo_notifications_private.eligible(d.id,d.generation,d.owner_id,new.author_id,'guild_message',t.id,new.id)
   on conflict(installation_id,topic,event_id) do nothing;
 end if;
 return new;
end;$$;
revoke all on function renfo_notifications_private.enqueue_message() from public,anon,authenticated;
grant execute on function renfo_notifications_private.enqueue_message() to service_role;
create trigger enqueue_message_notification after insert on renfo_messages_private.messages
 for each row execute function renfo_notifications_private.enqueue_message();

create function renfo_notifications_private.enqueue_announcement() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if old.pinned or not new.pinned or new.kind<>'post' then return new;end if;
 -- Only the first pin is a new announcement. Repin never re-notifies, even
 -- after ephemeral outbox rows are purged. Existing pinned posts are not seeded.
 insert into renfo_notifications_private.announcement_events(post_id) values(new.id) on conflict do nothing;
 if not found then return new;end if;
 insert into renfo_notifications_private.outbox(installation_id,generation,recipient_id,sender_id,topic,scope_id,event_id)
   select d.id,d.generation,d.owner_id,new.author_id,'guild_announcement',new.guild_id,new.id
   from renfo_guilds_private.members m join renfo_notifications_private.installations d on d.owner_id=m.user_id where m.guild_id=new.guild_id
   and renfo_notifications_private.eligible(d.id,d.generation,d.owner_id,new.author_id,'guild_announcement',new.guild_id,new.id)
   on conflict(installation_id,topic,event_id) do nothing;
 return new;
end;$$;
revoke all on function renfo_notifications_private.enqueue_announcement() from public,anon,authenticated;
grant execute on function renfo_notifications_private.enqueue_announcement() to service_role;
create trigger enqueue_guild_announcement_notification after update of pinned on renfo_guilds_private.posts
 for each row execute function renfo_notifications_private.enqueue_announcement();

-- Register (auth required) and revoke (revocation-only capability). A random
-- installation proof is generated by the device and stored as SHA-256 only.
-- It cannot read, register, or expose the device's owner or token.
-- Generation fencing prevents stale requests from switching account binding.
create function public.renfo_notification_device_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare iid uuid; proof text; proof_hash_ text; gen integer; d renfo_notifications_private.installations%rowtype;
 token_ text; env_ text; dm boolean; gm boolean; ga boolean; attempts int; lease timestamptz;
begin
 iid:=(args->>'installationId')::uuid; proof:=args->>'proof';gen:=(args->>'generation')::int;
 if iid is null or proof is null or proof !~ '^[0-9a-f]{64}$' or proof=repeat('0',64) or gen is null or gen<=0 then return jsonb_build_object('error','invalid_request');end if;
 proof_hash_:=encode(sha256(convert_to(proof,'UTF8')),'hex');
 if op in ('reserve','register') then
   if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
   if op='register' then
   token_:=lower(args->>'deviceToken');env_:=args->>'environment';
   if token_ is null or token_ !~ '^[0-9a-f]+$' or length(token_) not between 32 and 512 or length(token_)%2<>0 or coalesce(env_,'') not in ('development','production')
     or jsonb_typeof(args->'directMessages') is distinct from 'boolean'
     or jsonb_typeof(args->'guildMessages') is distinct from 'boolean'
     or jsonb_typeof(args->'announcements') is distinct from 'boolean' then return jsonb_build_object('error','invalid_request');end if;
   dm:=(args->>'directMessages')::boolean;gm:=(args->>'guildMessages')::boolean;ga:=(args->>'announcements')::boolean;
   if not (dm or gm or ga) then return jsonb_build_object('error','invalid_request');end if;
   end if;
   perform pg_advisory_xact_lock(hashtextextended(actor::text,80));
   insert into renfo_notifications_private.registration_quota as q values(actor,1,now()+interval '15 minutes') on conflict(actor_id) do update
     set attempts=case when q.until_at<=now() then 1 else least(1000,q.attempts+1) end,
       until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts;
   if attempts>40 then return jsonb_build_object('error','try_later');end if;
 elsif op<>'revoke' then return jsonb_build_object('error','invalid_request');end if;
 perform pg_advisory_xact_lock(hashtextextended(iid::text,81));
 select * into d from renfo_notifications_private.installations x where x.id=iid;
 if op='revoke' then
   -- No unknown tombstone creation and no existence/proof oracle; only a
   -- previously registered installation can be revoked by its proof.
   if found and d.proof_hash=proof_hash_ and gen>=d.generation then
     delete from renfo_notifications_private.outbox x where x.installation_id=iid;
     update renfo_notifications_private.installations x set generation=gen,owner_id=null,device_token=null,environment=null,lease_until=null,
       direct_messages=false,guild_messages=false,announcements=false,updated_at=now() where x.id=iid;
   end if;
   return jsonb_build_object('ok',true);
 end if;
 if op='reserve' then
   -- A reservation is created before requesting/sending the first APNs
   -- token. A logout capability can therefore fence even an in-flight
   -- first registration; a response to an old reserve cannot register.
   if d.id is null then
     insert into renfo_notifications_private.installations(id,proof_hash,generation) values(iid,proof_hash_,gen);
   elsif d.proof_hash<>proof_hash_ or gen<d.generation then
     return jsonb_build_object('error','refresh_required');
   elsif gen>d.generation then
     delete from renfo_notifications_private.outbox x where x.installation_id=iid;
     update renfo_notifications_private.installations x set generation=gen,owner_id=null,device_token=null,environment=null,lease_until=null,
       direct_messages=false,guild_messages=false,announcements=false,updated_at=now() where x.id=iid;
   end if;
   return jsonb_build_object('ok',true);
 end if;
 if d.id is null then return jsonb_build_object('error','refresh_required');end if;
 if d.id is not null then
   if d.proof_hash<>proof_hash_ or gen<d.generation then return jsonb_build_object('error','refresh_required');end if;
   if gen=d.generation then
    if d.owner_id=actor and d.device_token=token_ and d.environment=env_ and d.direct_messages=dm and d.guild_messages=gm and d.announcements=ga and d.lease_until>now()
      then return jsonb_build_object('ok',true,'leaseUntil',d.lease_until);end if;
    return jsonb_build_object('error','refresh_required');
   end if;
 end if;
 if (select count(*) from renfo_notifications_private.installations x where x.owner_id=actor and x.id<>iid and x.lease_until>now())>=8
   then return jsonb_build_object('error','limit_reached');end if;
 -- No duplicate token association across installations. Reclaim an expired
 -- binding under a token lock without exposing or overriding a live device.
 perform pg_advisory_xact_lock(hashtextextended(env_||':'||token_,82));
 delete from renfo_notifications_private.outbox q using renfo_notifications_private.installations x
  where q.installation_id=x.id and x.id<>iid and x.environment=env_ and x.device_token=token_ and x.lease_until<=now();
 update renfo_notifications_private.installations x set owner_id=null,device_token=null,environment=null,lease_until=null,
  direct_messages=false,guild_messages=false,announcements=false,updated_at=now()
  where x.id<>iid and x.environment=env_ and x.device_token=token_ and x.lease_until<=now();
 if exists(select 1 from renfo_notifications_private.installations x where x.id<>iid and x.environment=env_ and x.device_token=token_) then return jsonb_build_object('error','refresh_required');end if;
 delete from renfo_notifications_private.outbox x where x.installation_id=iid;
 lease:=now()+interval '14 days';
 insert into renfo_notifications_private.installations(id,proof_hash,generation,owner_id,device_token,environment,direct_messages,guild_messages,announcements,lease_until)
 values(iid,proof_hash_,gen,actor,token_,env_,dm,gm,ga,lease) on conflict(id) do update
 set generation=excluded.generation,owner_id=excluded.owner_id,device_token=excluded.device_token,environment=excluded.environment,
   direct_messages=excluded.direct_messages,guild_messages=excluded.guild_messages,announcements=excluded.announcements,
   lease_until=excluded.lease_until,updated_at=now();
 return jsonb_build_object('ok',true,'leaseUntil',lease);
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('error','invalid_request');
when unique_violation then return jsonb_build_object('error','refresh_required');
end;$$;
revoke all on function public.renfo_notification_device_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_notification_device_command(uuid,text,jsonb) to service_role;

-- Only the scheduler calls the delivery RPC. A claim exposes IDs only; device
-- token is returned after current eligibility is verified and state transitions
-- to sending. Interrupted/ambiguous sends are never replayed automatically.
create function public.renfo_notification_delivery_command(op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare item renfo_notifications_private.outbox%rowtype; d renfo_notifications_private.installations%rowtype;
 oid uuid; cid uuid; outcome text; max_count int; result jsonb; delay_ interval;
begin
 if op='claim' then
  max_count:=least(10,greatest(1,coalesce((args->>'limit')::int,10)));
  with picked as (
   select q.id from renfo_notifications_private.outbox q where q.expires_at>now() and q.attempts<3 and q.next_attempt<=now()
   and (q.status='pending' or (q.status='claimed' and q.claim_until<=now()))
   order by q.next_attempt,q.created_at,q.id for update skip locked limit max_count
  ), claimed as (
   update renfo_notifications_private.outbox q set status='claimed',claim_id=gen_random_uuid(),claim_until=now()+interval '3 minutes'
    from picked where q.id=picked.id returning q.id,q.claim_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'claimId',x.claim_id)),'[]'::jsonb) into result from claimed x;
  return jsonb_build_object('items',result);
 end if;
 oid:=(args->>'id')::uuid;cid:=(args->>'claimId')::uuid;
 if oid is null or cid is null then return jsonb_build_object('error','invalid_request');end if;
 select * into item from renfo_notifications_private.outbox q where q.id=oid and q.claim_id=cid for update;
 if not found then return jsonb_build_object('eligible',false);end if;
 if op='preflight' then
  if item.status<>'claimed' or item.claim_until<=now() then return jsonb_build_object('eligible',false);end if;
  if item.expires_at<=now() or not renfo_notifications_private.eligible(item.installation_id,item.generation,item.recipient_id,item.sender_id,item.topic,item.scope_id,item.event_id) then
    update renfo_notifications_private.outbox set status='discarded' where id=oid;
    return jsonb_build_object('eligible',false);
  end if;
  select * into d from renfo_notifications_private.installations x where x.id=item.installation_id and x.generation=item.generation and x.owner_id=item.recipient_id and x.lease_until>now();
  if not found then update renfo_notifications_private.outbox set status='discarded' where id=oid;return jsonb_build_object('eligible',false);end if;
  update renfo_notifications_private.outbox set status='sending',attempts=attempts+1 where id=oid;
  return jsonb_build_object('eligible',true,'deviceToken',d.device_token,'environment',d.environment,
   'collapseId',encode(sha256(convert_to(item.installation_id::text||':'||item.topic||':'||item.scope_id::text,'UTF8')),'hex'));
 elsif op='settle' then
  if item.status<>'sending' then return jsonb_build_object('ok',false);end if;
  outcome:=args->>'outcome';
  if coalesce(outcome,'') not in ('sent','discarded','ambiguous','invalid_token','retry_throttled','retry_server') then return jsonb_build_object('error','invalid_request');end if;
  if outcome='invalid_token' then
    -- Do not revoke a newer registration after a stale provider response.
    update renfo_notifications_private.installations x set owner_id=null,device_token=null,environment=null,lease_until=null,
     direct_messages=false,guild_messages=false,announcements=false,updated_at=now()
     where x.id=item.installation_id and x.generation=item.generation and x.owner_id=item.recipient_id;
    if found then delete from renfo_notifications_private.outbox q where q.installation_id=item.installation_id and q.generation=item.generation;end if;
    return jsonb_build_object('ok',true);
  end if;
  delay_:=case when outcome='retry_server' then interval '15 minutes' else interval '2 minutes' end;
  if outcome in ('retry_throttled','retry_server') and item.attempts<3 and now()+delay_<item.expires_at then
    update renfo_notifications_private.outbox set status='pending',next_attempt=now()+delay_,claim_id=null,claim_until=null where id=oid;
  else update renfo_notifications_private.outbox set status=case when outcome='sent' then 'sent' else 'discarded' end,claim_id=null,claim_until=null where id=oid;
  end if;
  return jsonb_build_object('ok',true);
 end if;
 return jsonb_build_object('error','invalid_request');
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_notification_delivery_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_notification_delivery_command(text,jsonb) to service_role;

create function public.renfo_purge_notifications() returns void language plpgsql security invoker set search_path='' as $$
begin
 delete from renfo_notifications_private.outbox where expires_at<=now();
 delete from renfo_notifications_private.outbox q using renfo_notifications_private.installations d where q.installation_id=d.id and d.lease_until<=now();
 update renfo_notifications_private.installations set owner_id=null,device_token=null,environment=null,lease_until=null,
  direct_messages=false,guild_messages=false,announcements=false,updated_at=now() where lease_until<=now();
 delete from renfo_notifications_private.installations where owner_id is null and updated_at<now()-interval '30 days';
 delete from renfo_notifications_private.registration_quota where until_at<=now();
end;$$;
revoke all on function public.renfo_purge_notifications() from public,anon,authenticated;
grant execute on function public.renfo_purge_notifications() to service_role;
