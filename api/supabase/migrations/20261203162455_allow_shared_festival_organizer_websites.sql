create or replace function public.approve_festival_create_submission(
  p_submission_id uuid,
  p_reviewer_id uuid,
  p_review_notes text default null,
  p_target_festival_id integer default null,
  p_asset_keys jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_submission public.festival_create_submissions%rowtype;
  v_submission_updated public.festival_create_submissions%rowtype;
  v_created_festival public.festivals%rowtype;
  v_patch public.festivals%rowtype;
  v_proposed jsonb;
  v_db_changes jsonb;
  v_now timestamptz := now();
  v_place_id text;
  v_name text;
  v_city text;
  v_state text;
  v_duplicate public.festivals%rowtype;
  v_asset_keys jsonb := '{}'::jsonb;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service_role_required';
  end if;

  if p_target_festival_id is not null and p_target_festival_id < 1 then
    raise exception 'invalid_target_festival_id';
  end if;

  select *
    into v_submission
  from public.festival_create_submissions
  where id = p_submission_id
  for update;

  if not found then
    raise exception 'submission_not_found';
  end if;

  if v_submission.status <> 'pending' then
    raise exception 'submission_not_pending';
  end if;

  v_proposed := v_submission.proposed_festival;
  if v_proposed is null or jsonb_typeof(v_proposed) <> 'object' or v_proposed = '{}'::jsonb then
    raise exception 'empty_proposed_festival';
  end if;

  if p_asset_keys is not null then
    if jsonb_typeof(p_asset_keys) <> 'object' then
      raise exception 'invalid_asset_keys';
    end if;
    v_asset_keys := jsonb_strip_nulls(public.normalize_submission_asset_keys(p_asset_keys));
  end if;

  v_place_id := nullif(btrim(coalesce(v_proposed ->> 'placeId', '')), '');
  v_name := nullif(btrim(coalesce(v_proposed ->> 'name', '')), '');
  v_city := nullif(btrim(coalesce(v_proposed ->> 'city', '')), '');
  v_state := nullif(btrim(coalesce(v_proposed ->> 'state', '')), '');

  -- Different festivals can share an organizer website. Serialize only on the
  -- identities that the duplicate checks below actually compare.
  if v_place_id is not null then
    perform pg_advisory_xact_lock(64182001, hashtext(v_place_id));
  end if;
  if v_name is not null and v_city is not null and v_state is not null then
    perform pg_advisory_xact_lock(64182002,
      hashtext(lower(v_name) || '|' || lower(v_city) || '|' || upper(v_state)));
  end if;

  if v_place_id is not null then
    select *
      into v_duplicate
    from public.festivals
    where btrim(coalesce("placeID", '')) = v_place_id
    limit 1;
  end if;

  if v_duplicate.id is null and v_name is not null and v_city is not null and v_state is not null then
    select *
      into v_duplicate
    from public.festivals
    where lower(btrim(coalesce(name, ''))) = lower(v_name)
      and lower(btrim(coalesce(city, ''))) = lower(v_city)
      and upper(btrim(coalesce(state, ''))) = upper(v_state)
    limit 1;
  end if;

  if v_duplicate.id is not null then
    raise exception 'festival_duplicate_conflict';
  end if;

  if p_target_festival_id is not null then
    select *
      into v_duplicate
    from public.festivals
    where id = p_target_festival_id
    limit 1;

    if v_duplicate.id is not null then
      raise exception 'festival_id_conflict';
    end if;
  end if;

  v_proposed := (v_proposed - 'stateName') || v_asset_keys;
  v_db_changes := public.map_submission_festival_json_to_db_columns(v_proposed);

  select *
    into v_patch
  from jsonb_populate_record(null::public.festivals, v_db_changes);

  if p_target_festival_id is null then
    insert into public.festivals (
      name,
      abbreviation,
      address,
      attendance,
      city,
      "dateBegin",
      "dateEnd",
      description,
      email,
      established,
      facebook,
      instagram,
      latitude,
      longitude,
      "lostAndFound",
      "logoKey",
      "mapKey",
      "campKey",
      phone,
      "placeID",
      state,
      status,
      tickets,
      "timeBegin",
      "timeEnd",
      website,
      x,
      youtube,
      zip,
      modified
    )
    values (
      v_patch.name,
      v_patch.abbreviation,
      v_patch.address,
      v_patch.attendance,
      v_patch.city,
      v_patch."dateBegin",
      v_patch."dateEnd",
      v_patch.description,
      v_patch.email,
      v_patch.established,
      v_patch.facebook,
      v_patch.instagram,
      v_patch.latitude,
      v_patch.longitude,
      v_patch."lostAndFound",
      v_patch."logoKey",
      v_patch."mapKey",
      v_patch."campKey",
      v_patch.phone,
      v_patch."placeID",
      v_patch.state,
      coalesce(v_patch.status, 'Active'),
      v_patch.tickets,
      v_patch."timeBegin",
      v_patch."timeEnd",
      v_patch.website,
      v_patch.x,
      v_patch.youtube,
      v_patch.zip,
      v_now
    )
    returning *
      into v_created_festival;
  else
    insert into public.festivals (
      id,
      name,
      abbreviation,
      address,
      attendance,
      city,
      "dateBegin",
      "dateEnd",
      description,
      email,
      established,
      facebook,
      instagram,
      latitude,
      longitude,
      "lostAndFound",
      "logoKey",
      "mapKey",
      "campKey",
      phone,
      "placeID",
      state,
      status,
      tickets,
      "timeBegin",
      "timeEnd",
      website,
      x,
      youtube,
      zip,
      modified
    )
    values (
      p_target_festival_id,
      v_patch.name,
      v_patch.abbreviation,
      v_patch.address,
      v_patch.attendance,
      v_patch.city,
      v_patch."dateBegin",
      v_patch."dateEnd",
      v_patch.description,
      v_patch.email,
      v_patch.established,
      v_patch.facebook,
      v_patch.instagram,
      v_patch.latitude,
      v_patch.longitude,
      v_patch."lostAndFound",
      v_patch."logoKey",
      v_patch."mapKey",
      v_patch."campKey",
      v_patch.phone,
      v_patch."placeID",
      v_patch.state,
      coalesce(v_patch.status, 'Active'),
      v_patch.tickets,
      v_patch."timeBegin",
      v_patch."timeEnd",
      v_patch.website,
      v_patch.x,
      v_patch.youtube,
      v_patch.zip,
      v_now
    )
    returning *
      into v_created_festival;
  end if;

  insert into public.festival_revision_log (
    festival_id,
    create_submission_id,
    changed_by,
    previous_values,
    applied_values
  )
  values (
    v_created_festival.id,
    v_submission.id,
    p_reviewer_id,
    '{}'::jsonb,
    v_proposed
  );

  update public.festival_create_submissions
  set
    status = 'approved',
    review_notes = nullif(btrim(coalesce(p_review_notes, '')), ''),
    reviewed_by = p_reviewer_id,
    reviewed_at = v_now,
    created_festival_id = v_created_festival.id
  where id = p_submission_id
  returning *
    into v_submission_updated;

  return jsonb_build_object(
    'submission',
    to_jsonb(v_submission_updated),
    'festival',
    jsonb_build_object(
      'id', v_created_festival.id,
      'name', v_created_festival.name,
      'city', v_created_festival.city,
      'state', v_created_festival.state
    )
  );
end;
$$;

revoke all on function public.approve_festival_create_submission(uuid, uuid, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.approve_festival_create_submission(uuid, uuid, text, integer, jsonb) to service_role;
