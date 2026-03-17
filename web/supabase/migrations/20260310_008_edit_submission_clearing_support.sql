-- Migration: allow approved edit submissions to clear selected optional fields.
--
-- This keeps required/core identity fields non-clearable while permitting
-- explicit nulls for contact/resource/social/description fields.

create or replace function public.map_submission_festival_json_to_db_columns(payload jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object(
    'name', case when payload ? 'name' then payload -> 'name' else null end,
    'abbreviation', case when payload ? 'abbreviation' then payload -> 'abbreviation' else null end,
    'address', case when payload ? 'address' then payload -> 'address' else null end,
    'attendance', case when payload ? 'attendance' then payload -> 'attendance' else null end,
    'city', case when payload ? 'city' then payload -> 'city' else null end,
    'dateBegin', case when payload ? 'dateBegin' then payload -> 'dateBegin' else null end,
    'dateEnd', case when payload ? 'dateEnd' then payload -> 'dateEnd' else null end,
    'description', case when payload ? 'description' then payload -> 'description' else null end,
    'discontinued', case when payload ? 'discontinued' then payload -> 'discontinued' else null end,
    'email', case when payload ? 'email' then payload -> 'email' else null end,
    'established', case when payload ? 'established' then payload -> 'established' else null end,
    'facebook', case when payload ? 'facebook' then payload -> 'facebook' else null end,
    'instagram', case when payload ? 'instagram' then payload -> 'instagram' else null end,
    'latitude', case when payload ? 'latitude' then payload -> 'latitude' else null end,
    'longitude', case when payload ? 'longitude' then payload -> 'longitude' else null end,
    'lostAndFound', case when payload ? 'lostAndFound' then payload -> 'lostAndFound' else null end,
    'phone', case when payload ? 'phone' then payload -> 'phone' else null end,
    'placeID', case when payload ? 'placeId' then payload -> 'placeId' else null end,
    'state', case when payload ? 'state' then payload -> 'state' else null end,
    'stateName', case when payload ? 'stateName' then payload -> 'stateName' else null end,
    'status', case when payload ? 'status' then payload -> 'status' else null end,
    'tickets', case when payload ? 'tickets' then payload -> 'tickets' else null end,
    'timeBegin', case when payload ? 'timeBegin' then payload -> 'timeBegin' else null end,
    'timeEnd', case when payload ? 'timeEnd' then payload -> 'timeEnd' else null end,
    'website', case when payload ? 'website' then payload -> 'website' else null end,
    'x', case when payload ? 'x' then payload -> 'x' else null end,
    'youtube', case when payload ? 'youtube' then payload -> 'youtube' else null end,
    'zip', case when payload ? 'zip' then payload -> 'zip' else null end
  );
$$;

create or replace function public.approve_festival_edit_submission(
  p_submission_id uuid,
  p_reviewer_id uuid,
  p_review_notes text default null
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
  v_proposed jsonb;
  v_db_changes jsonb;
  v_previous jsonb := '{}'::jsonb;
  v_now timestamptz := now();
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

  v_proposed := v_submission.proposed_changes;
  if v_proposed is null or jsonb_typeof(v_proposed) <> 'object' or v_proposed = '{}'::jsonb then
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
  if v_proposed ? 'lostAndFound' then
    v_previous := v_previous || jsonb_build_object('lostAndFound', to_jsonb(v_festival."lostAndFound"));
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
    "lostAndFound" = case
      when v_proposed ? 'lostAndFound' then v_patch."lostAndFound"
      else f."lostAndFound"
    end,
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
