-- Migration: allow approved edit submissions to update festival coordinates.
--
-- Goals:
-- 1. Capture previous latitude/longitude values in revision history.
-- 2. Apply approved latitude/longitude edits to public.festivals.

create or replace function public.approve_festival_edit_submission(
  p_submission_id uuid,
  p_reviewer_id uuid,
  p_review_notes text default null,
  p_asset_keys jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_submission public.festival_edit_submissions%rowtype;
  v_submission_updated public.festival_edit_submissions%rowtype;
  v_festival public.festivals%rowtype;
  v_patch public.festivals%rowtype;
  v_proposed jsonb := '{}'::jsonb;
  v_db_changes jsonb;
  v_previous jsonb := '{}'::jsonb;
  v_now timestamptz := now();
  v_asset_keys jsonb := '{}'::jsonb;
begin
  if auth.role() <> 'service_role' then
    raise exception 'service_role_required';
  end if;

  select *
    into v_submission
  from public.festival_edit_submissions
  where id = p_submission_id
  for update;

  if not found then
    raise exception 'submission_not_found';
  end if;

  if v_submission.status <> 'pending' then
    raise exception 'submission_not_pending';
  end if;

  select *
    into v_festival
  from public.festivals
  where id = v_submission.festival_id
  for update;

  if not found then
    raise exception 'festival_not_found';
  end if;

  v_proposed := coalesce(v_submission.proposed_changes, '{}'::jsonb);
  if jsonb_typeof(v_proposed) <> 'object' then
    raise exception 'empty_proposed_changes';
  end if;

  if p_asset_keys is not null then
    if jsonb_typeof(p_asset_keys) <> 'object' then
      raise exception 'invalid_asset_keys';
    end if;
    v_asset_keys := jsonb_strip_nulls(public.normalize_submission_asset_keys(p_asset_keys));
  end if;

  v_proposed := v_proposed || v_asset_keys;
  if v_proposed = '{}'::jsonb then
    raise exception 'empty_proposed_changes';
  end if;

  v_db_changes := public.map_submission_festival_json_to_db_columns(v_proposed);

  if v_proposed ? 'address' then
    v_previous := v_previous || jsonb_build_object('address', to_jsonb(v_festival.address));
  end if;
  if v_proposed ? 'attendance' then
    v_previous := v_previous || jsonb_build_object('attendance', to_jsonb(v_festival.attendance));
  end if;
  if v_proposed ? 'city' then
    v_previous := v_previous || jsonb_build_object('city', to_jsonb(v_festival.city));
  end if;
  if v_proposed ? 'dateBegin' then
    v_previous := v_previous || jsonb_build_object('dateBegin', to_jsonb(v_festival."dateBegin"));
  end if;
  if v_proposed ? 'dateEnd' then
    v_previous := v_previous || jsonb_build_object('dateEnd', to_jsonb(v_festival."dateEnd"));
  end if;
  if v_proposed ? 'description' then
    v_previous := v_previous || jsonb_build_object('description', to_jsonb(v_festival.description));
  end if;
  if v_proposed ? 'discontinued' then
    v_previous := v_previous || jsonb_build_object('discontinued', to_jsonb(v_festival.discontinued));
  end if;
  if v_proposed ? 'email' then
    v_previous := v_previous || jsonb_build_object('email', to_jsonb(v_festival.email));
  end if;
  if v_proposed ? 'established' then
    v_previous := v_previous || jsonb_build_object('established', to_jsonb(v_festival.established));
  end if;
  if v_proposed ? 'facebook' then
    v_previous := v_previous || jsonb_build_object('facebook', to_jsonb(v_festival.facebook));
  end if;
  if v_proposed ? 'instagram' then
    v_previous := v_previous || jsonb_build_object('instagram', to_jsonb(v_festival.instagram));
  end if;
  if v_proposed ? 'latitude' then
    v_previous := v_previous || jsonb_build_object('latitude', to_jsonb(v_festival.latitude));
  end if;
  if v_proposed ? 'longitude' then
    v_previous := v_previous || jsonb_build_object('longitude', to_jsonb(v_festival.longitude));
  end if;
  if v_proposed ? 'lostAndFound' then
    v_previous := v_previous || jsonb_build_object('lostAndFound', to_jsonb(v_festival."lostAndFound"));
  end if;
  if v_proposed ? 'name' then
    v_previous := v_previous || jsonb_build_object('name', to_jsonb(v_festival.name));
  end if;
  if v_proposed ? 'logoKey' then
    v_previous := v_previous || jsonb_build_object('logoKey', to_jsonb(v_festival."logoKey"));
  end if;
  if v_proposed ? 'mapKey' then
    v_previous := v_previous || jsonb_build_object('mapKey', to_jsonb(v_festival."mapKey"));
  end if;
  if v_proposed ? 'campKey' then
    v_previous := v_previous || jsonb_build_object('campKey', to_jsonb(v_festival."campKey"));
  end if;
  if v_proposed ? 'phone' then
    v_previous := v_previous || jsonb_build_object('phone', to_jsonb(v_festival.phone));
  end if;
  if v_proposed ? 'placeId' then
    v_previous := v_previous || jsonb_build_object('placeId', to_jsonb(v_festival."placeID"));
  end if;
  if v_proposed ? 'state' then
    v_previous := v_previous || jsonb_build_object('state', to_jsonb(v_festival.state));
  end if;
  if v_proposed ? 'stateName' then
    v_previous := v_previous || jsonb_build_object('stateName', to_jsonb(v_festival."stateName"));
  end if;
  if v_proposed ? 'status' then
    v_previous := v_previous || jsonb_build_object('status', to_jsonb(v_festival.status));
  end if;
  if v_proposed ? 'tickets' then
    v_previous := v_previous || jsonb_build_object('tickets', to_jsonb(v_festival.tickets));
  end if;
  if v_proposed ? 'timeBegin' then
    v_previous := v_previous || jsonb_build_object('timeBegin', to_jsonb(v_festival."timeBegin"));
  end if;
  if v_proposed ? 'timeEnd' then
    v_previous := v_previous || jsonb_build_object('timeEnd', to_jsonb(v_festival."timeEnd"));
  end if;
  if v_proposed ? 'website' then
    v_previous := v_previous || jsonb_build_object('website', to_jsonb(v_festival.website));
  end if;
  if v_proposed ? 'x' then
    v_previous := v_previous || jsonb_build_object('x', to_jsonb(v_festival.x));
  end if;
  if v_proposed ? 'youtube' then
    v_previous := v_previous || jsonb_build_object('youtube', to_jsonb(v_festival.youtube));
  end if;
  if v_proposed ? 'zip' then
    v_previous := v_previous || jsonb_build_object('zip', to_jsonb(v_festival.zip));
  end if;

  select *
    into v_patch
  from jsonb_populate_record(null::public.festivals, v_db_changes);

  update public.festivals as f
  set
    address = coalesce(v_patch.address, f.address),
    attendance = coalesce(v_patch.attendance, f.attendance),
    city = coalesce(v_patch.city, f.city),
    "dateBegin" = coalesce(v_patch."dateBegin", f."dateBegin"),
    "dateEnd" = coalesce(v_patch."dateEnd", f."dateEnd"),
    description = case when v_proposed ? 'description' then v_patch.description else f.description end,
    discontinued = coalesce(v_patch.discontinued, f.discontinued),
    email = case when v_proposed ? 'email' then v_patch.email else f.email end,
    established = coalesce(v_patch.established, f.established),
    facebook = case when v_proposed ? 'facebook' then v_patch.facebook else f.facebook end,
    instagram = case when v_proposed ? 'instagram' then v_patch.instagram else f.instagram end,
    latitude = coalesce(v_patch.latitude, f.latitude),
    longitude = coalesce(v_patch.longitude, f.longitude),
    "lostAndFound" = case
      when v_proposed ? 'lostAndFound' then v_patch."lostAndFound"
      else f."lostAndFound"
    end,
    name = coalesce(v_patch.name, f.name),
    "logoKey" = case when v_proposed ? 'logoKey' then v_patch."logoKey" else f."logoKey" end,
    "mapKey" = case when v_proposed ? 'mapKey' then v_patch."mapKey" else f."mapKey" end,
    "campKey" = case when v_proposed ? 'campKey' then v_patch."campKey" else f."campKey" end,
    phone = case when v_proposed ? 'phone' then v_patch.phone else f.phone end,
    "placeID" = coalesce(v_patch."placeID", f."placeID"),
    state = coalesce(v_patch.state, f.state),
    "stateName" = coalesce(v_patch."stateName", f."stateName"),
    status = coalesce(v_patch.status, f.status),
    tickets = case when v_proposed ? 'tickets' then v_patch.tickets else f.tickets end,
    "timeBegin" = coalesce(v_patch."timeBegin", f."timeBegin"),
    "timeEnd" = coalesce(v_patch."timeEnd", f."timeEnd"),
    website = case when v_proposed ? 'website' then v_patch.website else f.website end,
    x = case when v_proposed ? 'x' then v_patch.x else f.x end,
    youtube = case when v_proposed ? 'youtube' then v_patch.youtube else f.youtube end,
    zip = coalesce(v_patch.zip, f.zip),
    modified = v_now
  where f.id = v_submission.festival_id
  returning *
    into v_festival;

  insert into public.festival_revision_log (
    festival_id,
    submission_id,
    changed_by,
    previous_values,
    applied_values
  )
  values (
    v_submission.festival_id,
    v_submission.id,
    p_reviewer_id,
    v_previous,
    v_proposed
  );

  update public.festival_edit_submissions
  set
    status = 'approved',
    review_notes = nullif(btrim(coalesce(p_review_notes, '')), ''),
    reviewed_by = p_reviewer_id,
    reviewed_at = v_now
  where id = p_submission_id
  returning *
    into v_submission_updated;

  return jsonb_build_object(
    'submission',
    to_jsonb(v_submission_updated)
  );
end;
$$;

revoke all on function public.approve_festival_edit_submission(uuid, uuid, text, jsonb) from public;
grant execute on function public.approve_festival_edit_submission(uuid, uuid, text, jsonb) to service_role;
