alter table public.festival_create_submissions
  add column schedule_proposal jsonb check (schedule_proposal is null or jsonb_typeof(schedule_proposal) = 'object');

create trigger festival_create_schedule_proposal_immutable before update on public.festival_create_submissions
  for each row execute function public.guard_edit_schedule_proposal();

alter table public.festival_schedule_submissions
  add column parent_create_submission_id uuid unique references public.festival_create_submissions(id) on delete restrict;

create function public.approve_festival_create_with_schedule(
  p_submission_id uuid, p_reviewer_id uuid, p_review_notes text default null,
  p_target_festival_id integer default null, p_asset_keys jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = pg_catalog,public as $$
declare
  proposal public.festival_create_submissions;
  result jsonb;
  child jsonb;
  target public.festivals;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service_role_required'; end if;
  select * into proposal from public.festival_create_submissions where id = p_submission_id for update;
  if not found then raise exception 'submission_not_found'; end if;
  if proposal.status <> 'pending' then raise exception 'submission_not_pending'; end if;
  if proposal.schedule_proposal is not null and (p_target_festival_id is not null or
      proposal.proposed_festival ?| array['dateBegin','dateEnd','timeBegin','timeEnd'] or
      proposal.schedule_proposal ?| array['festivalId','seasonId','expectedVersion']) then
    raise exception 'invalid_schedule_target';
  end if;

  result := public.approve_festival_create_submission(p_submission_id,p_reviewer_id,p_review_notes,p_target_festival_id,p_asset_keys);
  if proposal.schedule_proposal is null then return result; end if;

  select * into strict target from public.festivals where id = (result #>> '{festival,id}')::integer for update;
  child := public.submit_festival_schedule(proposal.submitted_by, proposal.id,
    proposal.schedule_proposal || jsonb_build_object('festivalId',target.id,'seasonId',target.legacy_season_id,
      'expectedVersion',target.schedule_version));
  if child->>'status' is distinct from 'pending' or child->>'idempotency_key' is distinct from proposal.id::text then
    raise exception 'duplicate_schedule_submission';
  end if;
  update public.festival_schedule_submissions set parent_create_submission_id = proposal.id where id = (child->>'id')::uuid;
  perform public.review_festival_schedule((child->>'id')::uuid,p_reviewer_id,'approve',p_review_notes);
  return result;
end $$;

revoke all on function public.approve_festival_create_with_schedule(uuid,uuid,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.approve_festival_create_with_schedule(uuid,uuid,text,integer,jsonb) to service_role;
