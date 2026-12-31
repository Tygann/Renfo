begin;
set local lock_timeout = '5s';

-- Preserve approved canonical schedules and anonymized provenance. Pending or
-- rejected personal submissions are removed by the deletion transaction.
alter table public.festival_schedule_revisions
 drop constraint festival_schedule_revisions_changed_by_fkey,
 add constraint festival_schedule_revisions_changed_by_fkey foreign key(changed_by) references auth.users(id) on delete set null;
alter table public.festival_schedule_submissions
 alter column submitted_by drop not null,
 drop constraint festival_schedule_submissions_submitted_by_fkey,
 add constraint festival_schedule_submissions_submitted_by_fkey foreign key(submitted_by) references auth.users(id) on delete set null,
 drop constraint festival_schedule_submissions_reviewed_by_fkey,
 add constraint festival_schedule_submissions_reviewed_by_fkey foreign key(reviewed_by) references auth.users(id) on delete set null,
 add constraint schedule_submission_actor_present check(submitted_by is not null or status='approved');

-- Durable deletion journal contains only trusted UUIDs, never raw object keys,
-- bearer credentials, email addresses or arbitrary client-supplied prefixes.
create schema renfo_account_private;
revoke all on schema renfo_account_private from public,anon,authenticated;
grant usage on schema renfo_account_private to service_role;
create table renfo_account_private.media_cleanup(
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 kind text not null check(kind in ('avatar','create','edit')),
 object_id uuid not null,
 ready_at timestamptz not null default now(),
 lease_id uuid,
 lease_until timestamptz,
 pass smallint not null default 0 check(pass between 0 and 1),
 unique(kind,object_id),
 check(kind<>'avatar' or actor_id=object_id)
);
create index account_media_cleanup_ready on renfo_account_private.media_cleanup(ready_at,id);
create index account_media_cleanup_actor on renfo_account_private.media_cleanup(actor_id);
alter table renfo_account_private.media_cleanup enable row level security;
revoke all on renfo_account_private.media_cleanup from public,anon,authenticated;
grant select,update,delete on renfo_account_private.media_cleanup to service_role;

-- Use the user's bearer JWT even from the Worker. A valid signed JWT is not
-- enough for a destructive operation: its underlying session must still exist,
-- belong to the caller and be unexpired. No actor or target argument.
create function public.renfo_account_delete() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); sid uuid; apple boolean; affected_guilds uuid[];
begin
 if actor is null or coalesce(auth.jwt()->>'session_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
  raise exception 'not_signed_in' using errcode='42501';
 end if;
 sid:=(auth.jwt()->>'session_id')::uuid;
 -- Same actor serialization as guild commands; lock the auth row so
 -- concurrent FK-backed writes cannot survive a successful account removal.
 perform pg_advisory_xact_lock(hashtextextended(actor::text,31));
 perform 1 from auth.users u where u.id=actor and coalesce(u.is_anonymous,false)=false for update;
 if not found then raise exception 'not_signed_in' using errcode='42501';end if;
 perform 1 from auth.sessions s where s.id=sid and s.user_id=actor
  and (s.not_after is null or s.not_after>now()) for update;
 if not found then raise exception 'not_signed_in' using errcode='42501';end if;
 select exists(select 1 from auth.identities i where i.user_id=actor and i.provider='apple') into apple;
 select array_agg(g.id) into affected_guilds from renfo_guilds_private.guilds g
  where g.owner_id=actor or exists(select 1 from renfo_guilds_private.members m where m.guild_id=g.id and m.user_id=actor);

 insert into renfo_account_private.media_cleanup(actor_id,kind,object_id)
 values(actor,'avatar',actor);
 insert into renfo_account_private.media_cleanup(actor_id,kind,object_id)
  select actor,'create',s.id from public.festival_create_submissions s where s.submitted_by=actor;
 insert into renfo_account_private.media_cleanup(actor_id,kind,object_id)
  select actor,'edit',s.id from public.festival_edit_submissions s where s.submitted_by=actor;

 -- Explicitly detach RESTRICT links before cascading account-owned rows.
 delete from public.festival_monitoring_state s where s.actor_id=actor;
 delete from public.festival_monitoring_checks c where c.actor_id=actor;
 update public.festival_monitoring_checks c set edit_submission_id=null
  where exists(select 1 from public.festival_edit_submissions s where s.id=c.edit_submission_id and s.submitted_by=actor);
 update public.festival_monitoring_checks c set submission_id=null
  where exists(select 1 from public.festival_schedule_submissions s where s.id=c.submission_id and s.submitted_by=actor and s.status<>'approved');
 update public.festival_schedule_revisions r set submission_id=null
  where exists(select 1 from public.festival_schedule_submissions s where s.id=r.submission_id and s.submitted_by=actor and s.status<>'approved');
 update public.festival_schedule_submissions s set parent_edit_submission_id=null
  where exists(select 1 from public.festival_edit_submissions p where p.id=s.parent_edit_submission_id and p.submitted_by=actor);
 update public.festival_schedule_submissions s set parent_create_submission_id=null
  where exists(select 1 from public.festival_create_submissions p where p.id=s.parent_create_submission_id and p.submitted_by=actor);
 delete from public.festival_schedule_submissions s where s.submitted_by=actor and s.status<>'approved';
 -- Retain approved nonpersonal normalized schedule evidence, without actor
 -- identity or reviewer-authored notes belonging to the deleted account.
 update public.festival_schedule_submissions set review_notes=null where reviewed_by=actor or submitted_by=actor;
 -- Submission notes are free text rather than canonical schedule data.
 -- Keep official evidence links and normalized dates, not authored excerpts.
 update public.festival_schedule_submissions s set proposal=
  case when jsonb_typeof(s.proposal->'evidence')='array' then
   jsonb_set(s.proposal-'submissionNotes','{evidence}',coalesce((select jsonb_agg(item.value-'excerpt' order by item.ordinality)
    from jsonb_array_elements(s.proposal->'evidence') with ordinality item(value,ordinality)),'[]'::jsonb))
  else s.proposal-'submissionNotes' end
  where s.submitted_by=actor and s.status='approved';
 update public.festival_edit_submissions set review_notes=null where reviewed_by=actor;
 update public.festival_create_submissions set review_notes=null where reviewed_by=actor;

 -- Removed content's report snapshots otherwise retain personal material
 -- after either the author or their thread has been deleted. Preserve reports
 -- about other surviving content and communities.
 delete from renfo_guilds_private.reports r where (r.kind='member' and r.target_id=actor)
  or (r.kind in ('post','event') and exists(select 1 from renfo_guilds_private.posts p where p.id=r.target_id and p.guild_id=r.guild_id and p.author_id=actor))
  or (r.kind='comment' and exists(select 1 from renfo_guilds_private.comments c join renfo_guilds_private.posts p on p.id=c.post_id
     where c.id=r.target_id and p.guild_id=r.guild_id and (c.author_id=actor or p.author_id=actor)));

 -- All refresh sessions, identities and FK-backed own data cascade. Guild
 -- owner SET NULL invokes existing unlisting trigger; surviving members and
 -- their posts/events remain, and existing ownership claim rules still apply.
 delete from auth.users where id=actor;
 if not found then raise exception 'not_signed_in' using errcode='42501';end if;
 delete from renfo_guilds_private.guilds g where g.id=any(affected_guilds) and g.owner_id is null
  and not exists(select 1 from renfo_guilds_private.members m where m.guild_id=g.id);
 return jsonb_build_object('ok',true,'appleRevocationRequired',apple);
end;$$;
revoke all on function public.renfo_account_delete() from public,anon,authenticated;
grant execute on function public.renfo_account_delete() to authenticated;

-- Compatibility for already-installed native builds; do not silently treat a
-- missing auth row as successful. New Worker requires the new explicit RPC.
create or replace function public.delete_user() returns void
language plpgsql security definer set search_path='' as $$ begin
 perform public.renfo_account_delete();
end;$$;
revoke all on function public.delete_user() from public,anon,authenticated;
grant execute on function public.delete_user() to authenticated;

-- Bounded leases avoid concurrent deletion work. A successful first pass is
-- repeated after a quiet interval to sweep any interrupted in-flight upload.
-- No raw keys or IDs come from the browser; service role alone drains the
-- queue. Completed rows disappear; transient failures remain retryable.
create function public.renfo_account_cleanup_claim(p_actor uuid default null,p_limit integer default 8) returns jsonb
language sql security invoker set search_path='' as $$
 with picked as (
  select j.id from renfo_account_private.media_cleanup j
  where (p_actor is null or j.actor_id=p_actor) and j.ready_at<=now()
   and (j.lease_until is null or j.lease_until<=now())
  order by j.ready_at,j.id limit least(greatest(coalesce(p_limit,8),1),8)
  for update skip locked
 ), claimed as (
  update renfo_account_private.media_cleanup j set lease_id=gen_random_uuid(),lease_until=now()+interval '5 minutes'
   from picked p where j.id=p.id
   returning j.id,j.kind,j.object_id,j.actor_id,j.lease_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'objectId',object_id,'actor',actor_id,'lease',lease_id)),'[]'::jsonb) from claimed
$$;
create function public.renfo_account_cleanup_finish(p_id uuid,p_lease uuid,p_complete boolean) returns boolean
language plpgsql security invoker set search_path='' as $$
declare current_pass smallint;
begin
 select j.pass into current_pass from renfo_account_private.media_cleanup j
  where j.id=p_id and j.lease_id=p_lease and j.lease_until>now() for update;
 if not found then return false;end if;
 if p_complete is true and current_pass=1 then
  delete from renfo_account_private.media_cleanup where id=p_id;
 else
  update renfo_account_private.media_cleanup set
    pass=case when p_complete is true then 1 else current_pass end,
    ready_at=now()+case when p_complete is true then interval '15 minutes' else interval '5 minutes' end,
    lease_id=null,lease_until=null where id=p_id;
 end if;
 return true;
end;$$;
create function public.renfo_account_cleanup_pending(p_actor uuid) returns boolean
language sql security invoker set search_path='' as $$
 select exists(select 1 from renfo_account_private.media_cleanup where actor_id=p_actor)
$$;
revoke all on function public.renfo_account_cleanup_claim(uuid,integer),public.renfo_account_cleanup_finish(uuid,uuid,boolean),public.renfo_account_cleanup_pending(uuid) from public,anon,authenticated;
grant execute on function public.renfo_account_cleanup_claim(uuid,integer),public.renfo_account_cleanup_finish(uuid,uuid,boolean),public.renfo_account_cleanup_pending(uuid) to service_role;
commit;
