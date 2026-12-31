begin;
-- Fail safely rather than queue indefinitely behind a long membership writer.
set local lock_timeout = '5s';
-- Track whether a member has had an eligible first membership. This marker
-- stores no guild identity, is never exposed, and survives leave/rejoin.
-- No existing primary or badge visibility is backfilled or modified.
create table renfo_guilds_private.first_membership_seen(
 user_id uuid primary key references auth.users(id) on delete cascade
);
alter table renfo_guilds_private.first_membership_seen enable row level security;
revoke all on renfo_guilds_private.first_membership_seen from public,anon,authenticated;
grant select,insert on renfo_guilds_private.first_membership_seen to service_role;
-- Serialize the seed and trigger installation against existing membership
-- writers, so concurrent membership creation cannot fall through the gap.
lock table renfo_guilds_private.members in share row exclusive mode;
insert into renfo_guilds_private.first_membership_seen(user_id)
 select distinct user_id from renfo_guilds_private.members
 on conflict do nothing;

create function renfo_guilds_private.assign_first_primary() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 insert into renfo_guilds_private.first_membership_seen(user_id) values(new.user_id)
 on conflict do nothing;
 if found then
  -- Existing consent is untouched; a successful new default is always private.
  -- The unique marker serializes distinct simultaneous membership commits.
  insert into renfo_guilds_private.primary_guilds(user_id,guild_id,visible)
   values(new.user_id,new.guild_id,false) on conflict(user_id) do nothing;
 end if;
 return new;
end;
$$;
revoke all on function renfo_guilds_private.assign_first_primary() from public,anon,authenticated;
grant execute on function renfo_guilds_private.assign_first_primary() to service_role;
create trigger guild_assign_first_primary after insert on renfo_guilds_private.members
 for each row execute function renfo_guilds_private.assign_first_primary();
commit;
