-- Per-guild announcement notification preference. Existing and new memberships
-- default off. Only current members may read or update their own preference.
create table renfo_guilds_private.announcement_preferences (
 guild_id uuid not null, user_id uuid not null, enabled boolean not null default false,
 revision integer not null default 1 check(revision>0), last_request_id uuid not null,
 primary key(guild_id,user_id),
 foreign key(guild_id,user_id) references renfo_guilds_private.members(guild_id,user_id) on delete cascade
);
alter table renfo_guilds_private.announcement_preferences enable row level security;
revoke all on renfo_guilds_private.announcement_preferences from public,anon,authenticated;
grant select,insert,update,delete on renfo_guilds_private.announcement_preferences to service_role;
create function public.renfo_guild_announcement_preference(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare gid uuid; rid uuid; rev integer; joined timestamptz; previous renfo_guilds_private.announcement_preferences%rowtype;
begin
 if actor is null or not renfo_friends_private.account_active(actor) then return jsonb_build_object('error','not_signed_in');end if;
 if op not in ('read','enable','disable') then return jsonb_build_object('error','invalid_request');end if;
 gid:=(args->>'guildId')::uuid;
 if gid is null then return jsonb_build_object('error','invalid_request');end if;
 if op='read' then perform pg_advisory_xact_lock_shared(hashtextextended(gid::text,32));
 else
  perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
  perform pg_advisory_xact_lock(hashtextextended(gid::text,32));
 end if;
 select m.joined_at into joined from renfo_guilds_private.members m where m.guild_id=gid and m.user_id=actor;
 if not found then return jsonb_build_object('error','unavailable');end if;
 select * into previous from renfo_guilds_private.announcement_preferences p where p.guild_id=gid and p.user_id=actor;
 if op='read' then return jsonb_build_object('enabled',coalesce(previous.enabled,false),'revision',coalesce(previous.revision,0),'membershipEpoch',joined);end if;
 rid:=(args->>'requestId')::uuid;
 if rid is null then return jsonb_build_object('error','invalid_request');end if;
 if op='enable' then
  rev:=(args->>'revision')::integer;
  if rev is null or rev<0 or args->>'membershipEpoch' is null then return jsonb_build_object('error','invalid_request');end if;
  if (args->>'membershipEpoch')::timestamptz is distinct from joined then return jsonb_build_object('error','refresh_required');end if;
  if previous.last_request_id=rid then
   if previous.enabled and previous.revision=rev+1 then return jsonb_build_object('enabled',true,'revision',previous.revision,'membershipEpoch',joined);end if;
   return jsonb_build_object('error','refresh_required');
  end if;
  if coalesce(previous.revision,0)<>rev then return jsonb_build_object('error','refresh_required');end if;
 else
  -- An opt-out does not depend on a potentially stale revision; even an
  -- opt-out before the delayed first opt-in fences that pending request.
  if previous.last_request_id=rid then
   if not previous.enabled then return jsonb_build_object('enabled',false,'revision',previous.revision,'membershipEpoch',joined);end if;
   return jsonb_build_object('error','refresh_required');
  end if;
 end if;
 insert into renfo_guilds_private.announcement_preferences(guild_id,user_id,enabled,revision,last_request_id)
 values(gid,actor,op='enable',coalesce(previous.revision,0)+1,rid)
 on conflict(guild_id,user_id) do update set enabled=excluded.enabled,revision=excluded.revision,last_request_id=excluded.last_request_id
 returning * into previous;
 return jsonb_build_object('enabled',previous.enabled,'revision',previous.revision,'membershipEpoch',joined);
exception when invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then return jsonb_build_object('error','invalid_request');
end;$$;
revoke all on function public.renfo_guild_announcement_preference(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.renfo_guild_announcement_preference(uuid,text,jsonb) to service_role;
