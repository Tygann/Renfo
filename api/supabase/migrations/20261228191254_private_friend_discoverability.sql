-- Private optional discoverability. No existing profile is enrolled by migration.
-- The row itself represents explicit opt-in. No client or Realtime grants.
create table renfo_friends_private.discoverability (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table renfo_friends_private.discoverability enable row level security;
revoke all on renfo_friends_private.discoverability from public,anon,authenticated;
grant select,insert,delete on renfo_friends_private.discoverability to service_role;

-- Existing operation implementation stays intact below the new branches.
create or replace function public.renfo_friend_command(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
<<cmd>>
declare
  target uuid; low_id uuid; high_id uuid; edge renfo_friends_private.edges%rowtype;
  prior renfo_friends_private.receipts%rowtype; mutation_id uuid; kind text; attempts integer;
  result jsonb; blocked jsonb; candidate jsonb; prefix text; t timestamptz:=now();
begin
  if actor is null then return jsonb_build_object('error','not_signed_in'); end if;
  if op='availability' then return jsonb_build_object('enabled',renfo_friends_private.account_active(actor)); end if;
  if not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in'); end if;
  -- These operations cannot modify relationships or access location. Account
  -- settings are private; the exact lookup remains available independently.
  if op in ('discoverability','set_discoverability','search') then
    perform pg_advisory_xact_lock(hashtextextended(actor::text,3));
    if op='discoverability' then
      return jsonb_build_object('discoverable',exists(select 1 from renfo_friends_private.discoverability d where d.user_id=actor));
    elsif op='set_discoverability' then
      if jsonb_typeof(args->'discoverable') is distinct from 'boolean' then return jsonb_build_object('error','invalid_request'); end if;
      if (args->>'discoverable')::boolean then
        insert into renfo_friends_private.discoverability(user_id) values(actor) on conflict do nothing;
      else
        delete from renfo_friends_private.discoverability d where d.user_id=actor;
      end if;
      return jsonb_build_object('discoverable',(args->>'discoverable')::boolean);
    end if;
    if jsonb_typeof(args->'username') is distinct from 'string' then return jsonb_build_object('error','invalid_request'); end if;
    prefix:=lower(trim(args->>'username'));
    if char_length(prefix) not between 2 and 100 or prefix ~ '[@[:cntrl:]]' then return jsonb_build_object('error','invalid_request'); end if;
    -- Search and exact lookup share the same bounded actor quota.
    insert into renfo_friends_private.quota as q values(actor,'lookup',1,t+interval '15 minutes') on conflict on constraint quota_pkey do update set
      attempts=case when q.until_at<=t then 1 else q.attempts+1 end,
      until_at=case when q.until_at<=t then t+interval '15 minutes' else q.until_at end
      returning q.attempts into attempts;
    if attempts>20 then return jsonb_build_object('error','try_later'); end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',matched.id,'username',matched.username,'status',matched.status)
      order by matched.exact desc,matched.normalized,matched.id),'[]'::jsonb)
      into result from (
        select p.id,p.username,lower(trim(p.username)) as normalized,lower(trim(p.username))=prefix as exact,
          case when e.accepted then 'friend' when e.requester=actor then 'outgoing' when e.requester=p.id then 'incoming' else 'none' end as status
        from public.profiles p
        left join renfo_friends_private.discoverability d on d.user_id=p.id
        left join renfo_friends_private.edges e on e.low_id=least(actor,p.id) and e.high_id=greatest(actor,p.id)
        where p.id<>actor and p.username is not null and char_length(trim(p.username))>0 and p.username !~ '[@[:cntrl:]]'
          and (lower(trim(p.username))=prefix or (d.user_id is not null and starts_with(lower(trim(p.username)),prefix)))
          and renfo_friends_private.account_active(p.id)
          and not exists(select 1 from renfo_friends_private.blocks b where (b.actor=renfo_friend_command.actor and b.target=p.id) or (b.target=renfo_friend_command.actor and b.actor=p.id))
        order by exact desc,normalized,p.id limit 10
      ) matched;
    return jsonb_build_object('candidates',result);
  end if;
  if op not in ('list','lookup','request','accept','decline','cancel','remove','block','unblock') then return jsonb_build_object('error','invalid_request'); end if;
  -- One actor serializes its quota and receipts; a second sorted-pair lock
  -- serializes conflicting requests / accept / block from either account.
  perform pg_advisory_xact_lock(hashtextextended(actor::text,3));
  if op<>'list' then
    if op in ('lookup','request') or (op='block' and args ? 'username') then
      select id into target from public.profiles where lower(trim(username))=lower(trim(args->>'username')) and id<>actor and renfo_friends_private.account_active(id);
    else target:=(args->>'targetId')::uuid; end if;
    kind:=case when op='lookup' then 'lookup' else 'mutation' end;
    if op<>'lookup' then
      mutation_id:=(args->>'requestId')::uuid;
      if mutation_id is null then return jsonb_build_object('error','invalid_request'); end if;
      select * into prior from renfo_friends_private.receipts r where r.actor=renfo_friend_command.actor and r.id=mutation_id and r.expires_at>t;
      if found then
        if prior.op<>op or prior.target is distinct from target then return jsonb_build_object('error','refresh_required'); end if;
        op:='list'; -- retry returns current state, never replays a revoked request
      end if;
    end if;
    if op<>'list' then
      insert into renfo_friends_private.quota as q values(actor,kind,1,t+interval '15 minutes') on conflict on constraint quota_pkey do update set
        attempts=case when q.until_at<=t then 1 else q.attempts+1 end,
        until_at=case when q.until_at<=t then t+interval '15 minutes' else q.until_at end
        returning q.attempts into attempts;
      if attempts>20 and op not in ('remove','block','unblock','decline','cancel') then return jsonb_build_object('error','try_later'); end if;
      if target is null or target=actor or not renfo_friends_private.account_active(target) or not exists(select 1 from public.profiles where id=target) then return jsonb_build_object('error','unavailable'); end if;
      if op in ('request','block') and args ? 'username' and (args->>'targetId')::uuid is distinct from target then return jsonb_build_object('error','refresh_required'); end if;
      low_id:=least(actor,target); high_id:=greatest(actor,target);
      perform pg_advisory_xact_lock(hashtextextended(low_id::text||':'||high_id::text,4));
      if op not in ('block','unblock','remove','decline','cancel') and exists(select 1 from renfo_friends_private.blocks b where (b.actor=renfo_friend_command.actor and b.target=cmd.target) or (b.actor=cmd.target and b.target=renfo_friend_command.actor)) then return jsonb_build_object('error','unavailable'); end if;
      select * into edge from renfo_friends_private.edges e where e.low_id=cmd.low_id and e.high_id=cmd.high_id;
      if op='lookup' then
        select jsonb_build_object('id',p.id,'username',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'status',case when edge.accepted then 'friend' when edge.requester=actor then 'outgoing' when edge.requester=target then 'incoming' else 'none' end) into candidate from public.profiles p where p.id=target;
        return jsonb_build_object('candidate',candidate);
      elsif op='request' then
        if edge.low_id is null then
          if (select count(*) from renfo_friends_private.edges e where (e.low_id=actor or e.high_id=actor))>=100 or (select count(*) from renfo_friends_private.edges e where (e.low_id=target or e.high_id=target))>=100 then return jsonb_build_object('error','limit_reached'); end if;
          insert into renfo_friends_private.edges values(low_id,high_id,actor,false);
        end if;
      elsif op='accept' then
        if edge.low_id is null or (edge.requester=actor and not edge.accepted) then return jsonb_build_object('error','unavailable'); end if;
        update renfo_friends_private.edges e set accepted=true where e.low_id=cmd.low_id and e.high_id=cmd.high_id;
      elsif op='decline' then
        delete from renfo_friends_private.edges e where e.low_id=cmd.low_id and e.high_id=cmd.high_id and not e.accepted and e.requester=target;
      elsif op='cancel' then
        delete from renfo_friends_private.edges e where e.low_id=cmd.low_id and e.high_id=cmd.high_id and not e.accepted and e.requester=actor;
      elsif op='remove' then
        delete from renfo_friends_private.edges e where e.low_id=cmd.low_id and e.high_id=cmd.high_id and e.accepted;
      elsif op='block' then
        if not (args ? 'username') and edge.low_id is null and not exists(select 1 from renfo_friends_private.blocks b where b.actor=renfo_friend_command.actor and b.target=cmd.target) then return jsonb_build_object('error','unavailable'); end if;
        if edge.low_id is null and attempts>20 then return jsonb_build_object('error','try_later'); end if;
        if exists(select 1 from renfo_friends_private.blocks b where b.actor=cmd.target and b.target=renfo_friend_command.actor) then return jsonb_build_object('error','unavailable'); end if;
        if edge.low_id is null and (select count(*) from renfo_friends_private.blocks b where b.actor=renfo_friend_command.actor)>=500 and not exists(select 1 from renfo_friends_private.blocks b where b.actor=renfo_friend_command.actor and b.target=cmd.target) then return jsonb_build_object('error','limit_reached'); end if;
        insert into renfo_friends_private.blocks values(actor,target) on conflict do nothing;
        delete from renfo_friends_private.edges e where e.low_id=cmd.low_id and e.high_id=cmd.high_id;
      elsif op='unblock' then
        delete from renfo_friends_private.blocks b where b.actor=renfo_friend_command.actor and b.target=cmd.target;
      end if;
      insert into renfo_friends_private.receipts values(actor,mutation_id,op,target,t+interval '24 hours') on conflict do nothing;
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'username',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'status',case when e.accepted then 'friend' when e.requester=actor then 'outgoing' else 'incoming' end) order by lower(p.username),p.id),'[]'::jsonb) into result
    from renfo_friends_private.edges e join public.profiles p on p.id=case when e.low_id=actor then e.high_id else e.low_id end
    where (e.low_id=actor or e.high_id=actor) and renfo_friends_private.account_active(p.id) and not exists(select 1 from renfo_friends_private.blocks b where (b.actor=renfo_friend_command.actor and b.target=p.id) or (b.target=renfo_friend_command.actor and b.actor=p.id));
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'username',case when p.username is null or position('@' in p.username)>0 then 'Renfo member' else p.username end,'status','blocked') order by lower(p.username),p.id),'[]'::jsonb) into blocked
    from renfo_friends_private.blocks b join public.profiles p on p.id=b.target where b.actor=renfo_friend_command.actor and renfo_friends_private.account_active(p.id);
  return jsonb_build_object('people',result,'blocked',blocked);
end; $$;
