-- A deliberately shared, short-lived link only identifies a friend candidate.
-- It neither creates a relationship nor shares location. No plaintext token is stored.
create table renfo_friends_private.links (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  digest text unique not null check (digest ~ '^[a-f0-9]{64}$'),
  username text not null,
  expires_at timestamptz not null
);
alter table renfo_friends_private.links enable row level security;
revoke all on renfo_friends_private.links from public,anon,authenticated;
grant select,insert,update,delete on renfo_friends_private.links to service_role;
create index friend_links_expiry on renfo_friends_private.links(expires_at);
-- A bounded issuance journal prevents delayed issue calls restoring revoked codes.
create table renfo_friends_private.link_issues (
  digest text primary key check (digest ~ '^[a-f0-9]{64}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
alter table renfo_friends_private.link_issues enable row level security;
revoke all on renfo_friends_private.link_issues from public,anon,authenticated;
grant select,insert,delete on renfo_friends_private.link_issues to service_role;
create index link_issues_expiry on renfo_friends_private.link_issues(expires_at);


create function public.renfo_friend_link_command(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
<<link_cmd>>
declare
  chosen renfo_friends_private.links%rowtype;
  current_name text; candidate jsonb; token_digest text:=args->>'digest';
  requested_id uuid; receipt_id uuid; prior renfo_friends_private.receipts%rowtype;
  attempts integer; t timestamptz:=now();
begin
  if actor is null or not renfo_friends_private.account_active(actor) then
    return jsonb_build_object('error','not_signed_in');
  end if;
  if op not in ('issue_link','revoke_link','preview_link','request_link') then
    return jsonb_build_object('error','invalid_request');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,3));
  if op='revoke_link' then
    delete from renfo_friends_private.links l where l.owner_id=actor;
    return jsonb_build_object('revoked',true);
  end if;
  if token_digest is null or token_digest !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('error','invalid_request');
  end if;
  if op='issue_link' then
    select p.username into current_name from public.profiles p where p.id=actor
      and char_length(trim(p.username)) between 1 and 100 and p.username !~ '[@[:cntrl:]]';
    if current_name is null then return jsonb_build_object('error','unavailable'); end if;
    select * into chosen from renfo_friends_private.links l where l.owner_id=actor;
    if chosen.digest=token_digest and chosen.username=current_name and chosen.expires_at>t then
      return jsonb_build_object('expiresAt',chosen.expires_at,'serverNow',t);
    end if;
    insert into renfo_friends_private.quota as q values(actor,'mutation',1,t+interval '15 minutes') on conflict on constraint quota_pkey do update set
      attempts=case when q.until_at<=t then 1 else q.attempts+1 end,
      until_at=case when q.until_at<=t then t+interval '15 minutes' else q.until_at end
      returning q.attempts into attempts;
    if attempts>20 then return jsonb_build_object('error','try_later'); end if;
    insert into renfo_friends_private.link_issues values(token_digest,actor,t+interval '24 hours') on conflict do nothing;
    if not found then return jsonb_build_object('error','refresh_required'); end if;
    insert into renfo_friends_private.links as l values(actor,token_digest,current_name,t+interval '10 minutes')
      on conflict(owner_id) do update set digest=excluded.digest,username=excluded.username,expires_at=excluded.expires_at;
    return jsonb_build_object('expiresAt',t+interval '10 minutes','serverNow',t);
  end if;
  if op='request_link' then
    if coalesce(args->>'targetId','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
       or coalesce(args->>'requestId','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then
      return jsonb_build_object('error','invalid_request');
    end if;
    requested_id:=(args->>'targetId')::uuid;
    receipt_id:=(args->>'requestId')::uuid;
    -- A committed request's retry returns current state, even if the original
    -- link has since expired or been revoked. It never replays a removed edge.
    select * into prior from renfo_friends_private.receipts r
      where r.actor=renfo_friend_link_command.actor and r.id=receipt_id and r.expires_at>t;
    if found then
      if prior.op<>'request' or prior.target is distinct from requested_id then
        return jsonb_build_object('error','refresh_required');
      end if;
      return public.renfo_friend_command(actor,'list','{}'::jsonb);
    end if;
  end if;
  -- Count invalid as well as valid token probes against the ordinary lookup
  -- quota; a valid lookup below also takes the ordinary quota and pair lock.
  select * into chosen from renfo_friends_private.links l
    where l.digest=token_digest and l.expires_at>t and l.owner_id<>actor for share;
  if not found or not renfo_friends_private.account_active(chosen.owner_id)
     or (op='request_link' and requested_id is distinct from chosen.owner_id)
     or not exists(select 1 from public.profiles p where p.id=chosen.owner_id and p.username=chosen.username) then
    insert into renfo_friends_private.quota as q values(actor,'lookup',1,t+interval '15 minutes') on conflict on constraint quota_pkey do update set
      attempts=case when q.until_at<=t then 1 else q.attempts+1 end,
      until_at=case when q.until_at<=t then t+interval '15 minutes' else q.until_at end
      returning q.attempts into attempts;
    return jsonb_build_object('error',case when attempts>20 then 'try_later' else 'unavailable' end);
  end if;
  if op='preview_link' then
    candidate:=public.renfo_friend_command(actor,'lookup',jsonb_build_object('username',chosen.username));
    if candidate ? 'error' then return candidate; end if;
    if candidate->'candidate'->>'id' is distinct from chosen.owner_id::text then
      return jsonb_build_object('error','unavailable');
    end if;
    return candidate||jsonb_build_object('expiresAt',chosen.expires_at,'serverNow',t);
  end if;
  return public.renfo_friend_command(actor,'request',jsonb_build_object(
    'username',chosen.username,'targetId',requested_id,'requestId',receipt_id));
end; $$;
revoke all on function public.renfo_friend_link_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_friend_link_command(uuid,text,jsonb) to service_role;

-- Extend the existing hourly cleanup without replacing other cleanup work.
create or replace function public.renfo_purge_friend_receipts() returns void
language plpgsql security invoker set search_path='' as $$
begin
  delete from renfo_friends_private.receipts where expires_at<=now();
  delete from renfo_friends_private.quota where until_at<=now();
  delete from renfo_friends_private.links where expires_at<=now();
  delete from renfo_friends_private.link_issues where expires_at<=now();
  delete from renfo_guilds_private.receipts where expires_at<=now();
  delete from renfo_guilds_private.quota where until_at<=now();
  delete from renfo_guilds_private.invites where expires_at<=now();
  delete from renfo_guilds_private.links where expires_at<=now();
  if to_regprocedure('renfo_guilds_private.purge_report_snapshots()') is not null then
    perform renfo_guilds_private.purge_report_snapshots();
  end if;
  delete from renfo_guilds_private.guilds g where g.owner_id is null
    and not exists(select 1 from renfo_guilds_private.members m where m.guild_id=g.id);
end; $$;
revoke all on function public.renfo_purge_friend_receipts() from public,anon,authenticated;
grant execute on function public.renfo_purge_friend_receipts() to service_role;
