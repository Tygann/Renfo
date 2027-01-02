-- Private date-only attendance intentions. Never inferred from location or check-ins.
-- Additive, service-only RPC; no client grants or public listing.
create schema renfo_attendance_private;
revoke all on schema renfo_attendance_private from public,anon,authenticated;
grant usage on schema renfo_attendance_private to service_role;
create table renfo_attendance_private.plans(
 user_id uuid not null references auth.users(id) on delete cascade,
 season_id uuid not null references public.festival_seasons(id) on delete cascade,
 opening_id bigint references public.festival_dates(id) on delete cascade,
 visibility text not null check(visibility in ('private','friends')),
 start_date date not null,end_date date not null,
 expires_at timestamptz not null,
 unique nulls not distinct(user_id,season_id,opening_id)
);
create index attendance_plans_season on renfo_attendance_private.plans(season_id,user_id);
create index attendance_plans_expiry on renfo_attendance_private.plans(expires_at);
create table renfo_attendance_private.receipts(
 actor_id uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null,
 digest text not null,
 expires_at timestamptz not null,
 primary key(actor_id,request_id)
);
create index attendance_receipts_expiry on renfo_attendance_private.receipts(expires_at);
create table renfo_attendance_private.quota(
 actor_id uuid primary key references auth.users(id) on delete cascade,
 attempts integer not null,
 until_at timestamptz not null
);
alter table renfo_attendance_private.plans enable row level security;
alter table renfo_attendance_private.receipts enable row level security;
alter table renfo_attendance_private.quota enable row level security;
revoke all on all tables in schema renfo_attendance_private from public,anon,authenticated;
grant select,insert,update,delete on all tables in schema renfo_attendance_private to service_role;

-- Use authoritative published dates; local timezone where known, UTC otherwise.
-- A season range is never expanded into speculative opening days.
create function renfo_attendance_private.options(fid bigint)
returns table(season_id uuid,opening_id bigint,label text,start_date date,end_date date,expires_at timestamptz)
language sql stable security invoker set search_path='' as $$
 with seasons as (
  select s.*,case when exists(select 1 from pg_catalog.pg_timezone_names z where z.name=s.timezone)
              then s.timezone else 'UTC' end zone
  from public.festival_seasons s join public.festivals f on f.id=s.festival_id
  where s.festival_id=fid and f.is_published is not false and coalesce(f.discontinued,false)=false
    and (s.origin='reviewed' or s.id=f.legacy_season_id) and s.event_status='scheduled' and s.date_status='confirmed'
    and s.start_date is not null and s.end_date is not null
 ), eligible as (
  select * from seasons s where s.end_date>=(now() at time zone s.zone)::date
    and s.start_date<=(now() at time zone s.zone)::date+interval '2 years'
 )
 select s.id,null::bigint,s.label,s.start_date,s.end_date,
        (s.end_date+1)::timestamp at time zone s.zone
 from eligible s
 union all
 select s.id,d.id,s.label,d.start_date,d.end_date,
        (d.end_date+1)::timestamp at time zone s.zone
 from eligible s join public.festival_dates d on d.festival_id=s.festival_id and d.season_id=s.id
 where d.record_kind='opening' and d.event_status='scheduled' and d.end_date>=(now() at time zone s.zone)::date
   and d.start_date>=s.start_date and d.end_date<=s.end_date
   and d.event_type='general_admission'
$$;
revoke all on function renfo_attendance_private.options(bigint) from public,anon,authenticated;
grant execute on function renfo_attendance_private.options(bigint) to service_role;

create function public.renfo_attendance_command(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare fid bigint; sid uuid; oid bigint; rid uuid; vis text; expiry timestamptz; plan_start date;plan_end date;
 digest_ text; existing text; attempts_ integer; choices jsonb; mine jsonb; friends jsonb;
begin
 if not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if op not in ('list','set','remove') then return jsonb_build_object('error','invalid_request');end if;
 fid:=(args->>'festivalId')::bigint;
 if fid is null or not exists(select 1 from public.festivals f where f.id=fid and f.is_published is not false) then
  return jsonb_build_object('error','unavailable');
 end if;
 if op<>'list' then
  sid:=(args->>'seasonId')::uuid;oid:=(args->>'openingId')::bigint;rid:=(args->>'requestId')::uuid;vis:=args->>'visibility';
  if sid is null or rid is null or (op='set' and (vis is null or vis not in ('private','friends'))) then
   return jsonb_build_object('error','invalid_request');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,81));
  delete from renfo_attendance_private.receipts r where r.actor_id=actor and r.expires_at<=now();
  delete from renfo_attendance_private.plans p where p.user_id=actor and p.expires_at<=now();
  digest_:=encode(sha256(convert_to(op||':'||args::text,'UTF8')),'hex');
  select r.digest into existing from renfo_attendance_private.receipts r where r.actor_id=actor and r.request_id=rid;
  if existing is not null and existing<>digest_ then return jsonb_build_object('error','refresh_required');end if;
  if existing is null then
   if not exists(select 1 from public.festival_seasons s where s.id=sid and s.festival_id=fid) then
    return jsonb_build_object('error','unavailable');
   end if;
   if op='set' then
    select o.expires_at,o.start_date,o.end_date into expiry,plan_start,plan_end from renfo_attendance_private.options(fid)o where o.season_id=sid and o.opening_id is not distinct from oid;
    if expiry is null or expiry<=now() then return jsonb_build_object('error','unavailable');end if;
    if (args->>'startDate')::date is distinct from plan_start or (args->>'endDate')::date is distinct from plan_end then return jsonb_build_object('error','refresh_required');end if;
    insert into renfo_attendance_private.quota as q values(actor,1,now()+interval '15 minutes')
     on conflict(actor_id) do update set attempts=case when q.until_at<=now() then 1 else least(q.attempts+1,1000) end,
     until_at=case when q.until_at<=now() then now()+interval '15 minutes' else q.until_at end returning q.attempts into attempts_;
    -- Revocation or switching to Private remains available even at the write limit.
    if attempts_>30 and not (vis='private' and exists(select 1 from renfo_attendance_private.plans p where p.user_id=actor and p.season_id=sid and p.opening_id is not distinct from oid and p.visibility='friends')) then return jsonb_build_object('error','try_later');end if;
    if not exists(select 1 from renfo_attendance_private.plans p where p.user_id=actor and p.season_id=sid and p.opening_id is not distinct from oid)
       and (select count(*) from renfo_attendance_private.plans p where p.user_id=actor)>=64 then
      return jsonb_build_object('error','limit_reached');
    end if;
    insert into renfo_attendance_private.plans(user_id,season_id,opening_id,visibility,start_date,end_date,expires_at)
     values(actor,sid,oid,vis,plan_start,plan_end,expiry)
     on conflict(user_id,season_id,opening_id) do update set visibility=excluded.visibility,start_date=excluded.start_date,end_date=excluded.end_date,expires_at=excluded.expires_at;
   else
    delete from renfo_attendance_private.plans p where p.user_id=actor and p.season_id=sid and p.opening_id is not distinct from oid;
    -- An absent slot is a confirmed no-op; do not create unbounded receipts.
    if not found then rid:=null;end if;
   end if;
   if rid is not null then insert into renfo_attendance_private.receipts values(actor,rid,digest_,now()+interval '24 hours');end if;
  end if; -- retry observes current state and cannot restore a revoked plan
 end if;
 with options as materialized (
  select * from renfo_attendance_private.options(fid) where expires_at>now()
  order by start_date,season_id,opening_id nulls first limit 400
 )
 select coalesce(jsonb_agg(jsonb_build_object('seasonId',o.season_id,'openingId',o.opening_id,
  'label',o.label,'startDate',o.start_date,'endDate',o.end_date)
  order by o.start_date,o.season_id,o.opening_id nulls first),'[]'::jsonb) into choices from options o;
 select coalesce(jsonb_agg(jsonb_build_object('seasonId',p.season_id,'openingId',p.opening_id,'visibility',p.visibility)
   order by p.season_id,p.opening_id nulls first),'[]'::jsonb) into mine
 from renfo_attendance_private.plans p where p.user_id=actor and p.expires_at>now()
   and exists(select 1 from jsonb_array_elements(choices)c where c->>'seasonId'=p.season_id::text and (c->>'openingId')::bigint is not distinct from p.opening_id and (c->>'startDate')::date=p.start_date and (c->>'endDate')::date=p.end_date);
 -- Filter accepted mutual edges, active accounts, and both-direction blocks
 -- inside the same statement as the returned identities. Never traverse guilds.
 select coalesce(jsonb_agg(jsonb_build_object('seasonId',x.season_id,'openingId',x.opening_id,
    'id',x.user_id,'username',x.username) order by lower(x.username),x.user_id,x.season_id,x.opening_id nulls first),'[]'::jsonb) into friends
 from (
   select p.season_id,p.opening_id,p.user_id,
       case when prof.username is null or position('@' in prof.username)>0
                       or char_length(btrim(prof.username)) not between 1 and 100
            then 'Renfo member' else prof.username end username
   from renfo_friends_private.edges edge
   join renfo_attendance_private.plans p on p.user_id=case when edge.low_id=actor then edge.high_id else edge.low_id end
   join public.profiles prof on prof.id=p.user_id
   where (edge.low_id=actor or edge.high_id=actor) and edge.accepted and p.visibility='friends' and p.expires_at>now()
       and renfo_friends_private.account_active(p.user_id)
       and not exists(select 1 from renfo_friends_private.blocks b where (b.actor=renfo_attendance_command.actor and b.target=p.user_id) or (b.target=renfo_attendance_command.actor and b.actor=p.user_id))
       and exists(select 1 from jsonb_array_elements(choices)c where c->>'seasonId'=p.season_id::text and (c->>'openingId')::bigint is not distinct from p.opening_id and (c->>'startDate')::date=p.start_date and (c->>'endDate')::date=p.end_date)
   order by p.user_id,p.season_id,p.opening_id nulls first limit 400
 )x;
 return jsonb_build_object('choices',choices,'mine',mine,'friends',friends);
exception when invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_attendance_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_attendance_command(uuid,text,jsonb) to service_role;

create function public.renfo_purge_attendance() returns void
language plpgsql security invoker set search_path='' as $$
begin
 delete from renfo_attendance_private.plans p where p.expires_at<=now() or not exists(
    select 1 from public.festival_seasons s
    cross join lateral renfo_attendance_private.options(s.festival_id) o
    where s.id=p.season_id and o.season_id=s.id and o.opening_id is not distinct from p.opening_id and o.start_date=p.start_date and o.end_date=p.end_date);
 delete from renfo_attendance_private.receipts where expires_at<=now();
 delete from renfo_attendance_private.quota where until_at<=now();
end;$$;
revoke all on function public.renfo_purge_attendance() from public,anon,authenticated;
grant execute on function public.renfo_purge_attendance() to service_role;
