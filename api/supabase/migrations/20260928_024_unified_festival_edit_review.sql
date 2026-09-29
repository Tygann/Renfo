begin;
set local lock_timeout='5s';

-- One user-facing edit may include a season and its opening days. Existing
-- schedule submissions remain valid and reviewable on their own.
alter table public.festival_edit_submissions
  add column schedule_proposal jsonb check (schedule_proposal is null or jsonb_typeof(schedule_proposal)='object');

create function public.guard_edit_schedule_proposal() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  if new.schedule_proposal is distinct from old.schedule_proposal then
    raise exception 'schedule_proposal_immutable';
  end if;
  return new;
end $$;
create trigger festival_edit_schedule_proposal_immutable before update on public.festival_edit_submissions
  for each row execute function public.guard_edit_schedule_proposal();
revoke all on function public.guard_edit_schedule_proposal() from public,anon,authenticated;
alter table public.festival_schedule_submissions
  add column parent_edit_submission_id uuid unique references public.festival_edit_submissions(id) on delete restrict;

create function public.approve_festival_edit_with_schedule(
  p_submission_id uuid,
  p_reviewer_id uuid,
  p_review_notes text default null,
  p_asset_keys jsonb default '{}'::jsonb
)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  edit public.festival_edit_submissions;
  child jsonb;
  result jsonb;
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required'; end if;
  select * into edit from public.festival_edit_submissions where id=p_submission_id for update;
  if not found then raise exception 'submission_not_found'; end if;
  if edit.status<>'pending' then raise exception 'submission_not_pending'; end if;
  if edit.schedule_proposal is null then
    return public.approve_festival_edit_submission(p_submission_id,p_reviewer_id,p_review_notes,p_asset_keys);
  end if;
  if (edit.schedule_proposal->>'festivalId')::bigint is distinct from edit.festival_id
    then raise exception 'invalid_schedule_target'; end if;

  -- Both existing review functions run in this RPC transaction. A stale
  -- schedule or any other failure rolls the listing approval back too.
  if edit.proposed_changes<>'{}'::jsonb or coalesce(p_asset_keys,'{}'::jsonb)<>'{}'::jsonb then
    result:=public.approve_festival_edit_submission(p_submission_id,p_reviewer_id,p_review_notes,p_asset_keys);
  else
    if not exists(select 1 from public.profiles where id=p_reviewer_id and lower(btrim(role)) in ('editor','admin'))
      then raise exception 'reviewer_role_required'; end if;
    update public.festival_edit_submissions as e set status='approved',reviewed_by=p_reviewer_id,
      reviewed_at=now(),review_notes=nullif(btrim(coalesce(p_review_notes,'')),'')
      where id=p_submission_id returning jsonb_build_object('submission',to_jsonb(e)) into result;
  end if;

  child:=public.submit_festival_schedule(edit.submitted_by,edit.id,edit.schedule_proposal);
  if child->>'status'<>'pending' or child->>'idempotency_key'<>edit.id::text
    then raise exception 'duplicate_schedule_submission'; end if;
  update public.festival_schedule_submissions set parent_edit_submission_id=edit.id where id=(child->>'id')::uuid;
  perform public.review_festival_schedule((child->>'id')::uuid,p_reviewer_id,'approve',p_review_notes);
  return result;
end $$;

revoke all on function public.approve_festival_edit_with_schedule(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.approve_festival_edit_with_schedule(uuid,uuid,text,jsonb) to service_role;
commit;
