-- Use only the above fictional rows. Simulate signed JWT claims as
-- authenticated DB role, proving the RPC derives its actor/session.
do $$begin
 if has_function_privilege('anon','public.delete_user()','execute') or has_function_privilege('anon','public.renfo_account_delete()','execute') then raise exception 'anonymous grant';end if;
 if has_function_privilege('authenticated','public.renfo_account_cleanup_claim(uuid,integer)','execute') or has_schema_privilege('authenticated','renfo_account_private','usage') then raise exception 'queue grant';end if;
end$$;
set role authenticated;
do $$
declare claims jsonb;
begin
 for claims in select jsonb_build_object('sub',public.fixture_id(a),'session_id',public.fixture_id(s))
 from (values(1,102),(1,999),(4,104),(5,105)) as bad(a,s)
 union all select jsonb_build_object('sub',public.fixture_id(1))
 loop
  perform set_config('request.jwt.claims',claims::text,false);
  begin perform public.renfo_account_delete();raise exception 'invalid session deleted actor';exception when insufficient_privilege then null;end;
 end loop;
end$$;
reset role;
do $$ begin
 if (select count(*) from auth.users)<>5 then raise exception 'failed authorization deleted data';end if;
 if exists(select 1 from renfo_account_private.media_cleanup) then raise exception 'failed authorization enqueued work';end if;
 begin
  insert into public.festival_schedule_submissions(id,submitted_by,status,proposal) values(public.fixture_id(999),null,'pending','{}');
  raise exception 'orphan pending proposal accepted';
 exception when check_violation then null; end;
end$$;
set role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',public.fixture_id(1),'session_id',public.fixture_id(101))::text,false);
do $$ begin
 if public.renfo_account_delete()<>jsonb_build_object('ok',true,'appleRevocationRequired',true) then raise exception 'missing confirmed apple outcome';end if;
 begin perform public.renfo_account_delete();raise exception 'deleted session replay accepted';exception when insufficient_privilege then null;end;
end$$;
reset role;
do $$begin
 if exists(select 1 from auth.users where id=public.fixture_id(1)) or exists(select 1 from auth.sessions where user_id=public.fixture_id(1)) or exists(select 1 from auth.identities where user_id=public.fixture_id(1)) or exists(select 1 from public.profiles where id=public.fixture_id(1)) then raise exception 'account data survived';end if;
 if not exists(select 1 from public.profiles where id=public.fixture_id(2)) or (select count(*) from public.festival_checkins)<>1 then raise exception 'unrelated account changed';end if;
 if (select count(*) from public.festival_schedule_submissions)<>2 or not exists(select 1 from public.festival_schedule_submissions where id=public.fixture_id(401) and submitted_by is null and parent_edit_submission_id is null and review_notes is null and proposal='{"date":"2027-01-01","evidence":[{"url":"https://example.invalid"}]}') then raise exception 'schedule provenance lost or personal pending retained';end if;
 if not exists(select 1 from public.festival_schedule_revisions where id=1 and changed_by is null and submission_id=public.fixture_id(401) and applied_values='{"date":"2027-01-01"}') or not exists(select 1 from public.festival_dates where id=1 and public_date='2027-01-01') then raise exception 'canonical schedule damaged';end if;
 if not exists(select 1 from public.festival_schedule_submissions where id=public.fixture_id(404) and submitted_by=public.fixture_id(2) and reviewed_by is null and review_notes is null) then raise exception 'review attribution cleanup failed';end if;
 if (select count(*) from public.festival_monitoring_state)<>1 or not exists(select 1 from public.festival_monitoring_checks where id=public.fixture_id(502) and submission_id is null and edit_submission_id is null) then raise exception 'monitoring restrictions not reconciled';end if;
 if exists(select 1 from renfo_guilds_private.guilds where id=public.fixture_id(602)) or not exists(select 1 from renfo_guilds_private.guilds where id=public.fixture_id(601) and owner_id is null and not discoverable) or not exists(select 1 from renfo_guilds_private.guilds where id=public.fixture_id(603) and owner_id=public.fixture_id(2) and discoverable) then raise exception 'guild lifecycle incorrect';end if;
 if not exists(select 1 from renfo_guilds_private.members where guild_id=public.fixture_id(601) and user_id=public.fixture_id(2) and title='Steward') or exists(select 1 from renfo_guilds_private.members where user_id=public.fixture_id(1)) then raise exception 'title/membership cleanup failed';end if;
 if (select count(*) from renfo_guilds_private.posts)<>2 or (select count(*) from renfo_guilds_private.comments)<>1 or (select count(*) from renfo_guilds_private.events)<>1 or (select count(*) from renfo_guilds_private.rsvps)<>1 or (select count(*) from renfo_guilds_private.reports)<>1 then raise exception 'personal or surviving content cleanup mismatch';end if;
 if (select count(*) from renfo_friends_private.edges)<>1 or exists(select 1 from renfo_people_private.grants where sharer=public.fixture_id(1) or recipient=public.fixture_id(1)) or exists(select 1 from renfo_people_private.nearby_pairs where low_id=public.fixture_id(1) or high_id=public.fixture_id(1)) then raise exception 'friend sharing cleanup mismatch';end if;
 if (select count(*) from renfo_account_private.media_cleanup)<>3 or exists(select 1 from renfo_account_private.media_cleanup where actor_id<>public.fixture_id(1)) then raise exception 'media cleanup scope mismatch';end if;
end$$;
set role service_role;
do $$
declare jobs jsonb; j jsonb; old_lease uuid;
begin
 if public.renfo_guild_member_titles(public.fixture_id(1),'list','{}')<>jsonb_build_object('error','not_signed_in') then raise exception 'deleted actor still authenticated';end if;
 if (public.renfo_guild_member_titles(public.fixture_id(2),'detail',jsonb_build_object('guildId',public.fixture_id(601)))->>'canClaim')::boolean is not true then raise exception 'survivor cannot claim ownerless guild';end if;
 if public.renfo_account_cleanup_claim(public.fixture_id(2),8)<>'[]'::jsonb then raise exception 'cross actor cleanup';end if;
 jobs:=public.renfo_account_cleanup_claim(public.fixture_id(1),99);
 if jsonb_array_length(jobs)<>3 then raise exception 'claim count';end if;
 if public.renfo_account_cleanup_claim(public.fixture_id(1),8)<>'[]'::jsonb then raise exception 'duplicate lease';end if;
 for j in select * from jsonb_array_elements(jobs) loop
  old_lease:=(j->>'lease')::uuid;
  if public.renfo_account_cleanup_finish((j->>'id')::uuid,public.fixture_id(999),true) then raise exception 'invalid lease accepted';end if;
  if not public.renfo_account_cleanup_finish((j->>'id')::uuid,old_lease,true) then raise exception 'first cleanup sweep failed';end if;
 end loop;
 if not public.renfo_account_cleanup_pending(public.fixture_id(1)) then raise exception 'quiet sweep not retained';end if;
 if public.renfo_account_cleanup_claim(public.fixture_id(1),8)<>'[]'::jsonb then raise exception 'quiet delay ignored';end if;
end$$;
reset role;
update renfo_account_private.media_cleanup set ready_at=now()-interval '1 minute';
set role service_role;
do $$declare j jsonb; begin
 for j in select * from jsonb_array_elements(public.renfo_account_cleanup_claim(public.fixture_id(1),8)) loop
  if not public.renfo_account_cleanup_finish((j->>'id')::uuid,(j->>'lease')::uuid,true) then raise exception 'second sweep failed';end if;
 end loop;
 if public.renfo_account_cleanup_pending(public.fixture_id(1)) then raise exception 'completed queue retained personal UUIDs';end if;
end$$;
reset role;
-- Existing native legacy void RPC still works with valid active non-Apple session.
set role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',public.fixture_id(3),'session_id',public.fixture_id(103))::text,false);
select public.delete_user();
reset role;
do $$ begin
 if exists(select 1 from auth.users where id=public.fixture_id(3)) or not exists(select 1 from auth.users where id=public.fixture_id(2)) then raise exception 'legacy native compatibility failed';end if;
end$$;
