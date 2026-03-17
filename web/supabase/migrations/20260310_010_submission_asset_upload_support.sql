-- Migration: add moderated festival submission asset support.
--
-- Goals:
-- 1. Keep uploaded create/edit submission assets on the submission rows instead
--    of introducing a separate asset table.
-- 2. Let review approvals publish asset keys into public.festivals atomically
--    with the approved submission payload.
-- 3. Reserve a festival id ahead of create approval so approved assets can land
--    in the final festivals/{festivalId}/... key structure.

alter table public.festival_edit_submissions
  add column if not exists asset_uploads jsonb not null default '{}'::jsonb;

alter table public.festival_create_submissions
  add column if not exists asset_uploads jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where c.conname = 'festival_edit_submissions_asset_uploads_object_chk'
      and t.relname = 'festival_edit_submissions'
      and n.nspname = 'public'
  ) then
    alter table public.festival_edit_submissions
      add constraint festival_edit_submissions_asset_uploads_object_chk
      check (jsonb_typeof(asset_uploads) = 'object');
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where c.conname = 'festival_create_submissions_asset_uploads_object_chk'
      and t.relname = 'festival_create_submissions'
      and n.nspname = 'public'
  ) then
    alter table public.festival_create_submissions
      add constraint festival_create_submissions_asset_uploads_object_chk
      check (jsonb_typeof(asset_uploads) = 'object');
  end if;
end
$$;

comment on column public.festival_edit_submissions.asset_uploads is
  'Private uploaded asset metadata keyed by asset type (logo/map/camp) until moderation publishes the asset.';

comment on column public.festival_create_submissions.asset_uploads is
  'Private uploaded asset metadata keyed by asset type (logo/map/camp) until moderation publishes the asset.';

create or replace function public.normalize_submission_asset_keys(payload jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object(
    'logoKey',
      case
        when payload ? 'logoKey'
          and nullif(btrim(coalesce(payload ->> 'logoKey', '')), '') is not null
        then to_jsonb(nullif(btrim(coalesce(payload ->> 'logoKey', '')), ''))
        else null
      end,
    'mapKey',
      case
        when payload ? 'mapKey'
          and nullif(btrim(coalesce(payload ->> 'mapKey', '')), '') is not null
        then to_jsonb(nullif(btrim(coalesce(payload ->> 'mapKey', '')), ''))
        else null
      end,
    'campKey',
      case
        when payload ? 'campKey'
          and nullif(btrim(coalesce(payload ->> 'campKey', '')), '') is not null
        then to_jsonb(nullif(btrim(coalesce(payload ->> 'campKey', '')), ''))
        else null
      end
  );
$$;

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
    'logoKey', case when payload ? 'logoKey' then payload -> 'logoKey' else null end,
    'mapKey', case when payload ? 'mapKey' then payload -> 'mapKey' else null end,
    'campKey', case when payload ? 'campKey' then payload -> 'campKey' else null end,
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

create or replace function public.reserve_next_festival_id()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next_id bigint;
begin
  if auth.role() <> 'service_role' then
    raise exception 'service_role_required';
  end if;

  select nextval(pg_get_serial_sequence('public.festivals', 'id'))
    into v_next_id;

  return v_next_id::integer;
end;
$$;

drop function if exists public.approve_festival_edit_submission(uuid, uuid, text);
drop function if exists public.approve_festival_create_submission(uuid, uuid, text);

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
  v_proposed jsonb;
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

  v_proposed := v_submission.proposed_changes;
  if v_proposed is null or jsonb_typeof(v_proposed) <> 'object' or v_proposed = '{}'::jsonb then
    raise exception 'empty_proposed_changes';
  end if;

  if p_asset_keys is not null then
    if jsonb_typeof(p_asset_keys) <> 'object' then
      raise exception 'invalid_asset_keys';
    end if;
    v_asset_keys := jsonb_strip_nulls(public.normalize_submission_asset_keys(p_asset_keys));
  end if;

  v_proposed := v_proposed || v_asset_keys;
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
    "lostAndFound" = case
      when v_proposed ? 'lostAndFound' then v_patch."lostAndFound"
      else f."lostAndFound"
    end,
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
  v_website text;
  v_name text;
  v_city text;
  v_state text;
  v_lock_key text;
  v_duplicate public.festivals%rowtype;
  v_asset_keys jsonb := '{}'::jsonb;
begin
  if auth.role() <> 'service_role' then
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
  v_website := nullif(btrim(coalesce(v_proposed ->> 'website', '')), '');
  v_name := nullif(btrim(coalesce(v_proposed ->> 'name', '')), '');
  v_city := nullif(btrim(coalesce(v_proposed ->> 'city', '')), '');
  v_state := nullif(btrim(coalesce(v_proposed ->> 'state', '')), '');

  v_lock_key := coalesce(
    lower(v_place_id),
    lower(v_website),
    lower(coalesce(v_name, '')) || '|' || lower(coalesce(v_city, '')) || '|' || upper(coalesce(v_state, '')),
    p_submission_id::text
  );
  perform pg_advisory_xact_lock(hashtext(v_lock_key));

  if v_place_id is not null then
    select *
      into v_duplicate
    from public.festivals
    where btrim(coalesce("placeID", '')) = v_place_id
    limit 1;
  end if;

  if v_duplicate.id is null and v_website is not null then
    select *
      into v_duplicate
    from public.festivals
    where lower(btrim(coalesce(website, ''))) = lower(v_website)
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

  v_proposed := v_proposed || v_asset_keys;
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
      "stateName",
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
      v_patch."stateName",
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
      "stateName",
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
      v_patch."stateName",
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
      'state', v_created_festival.state,
      'stateName', v_created_festival."stateName"
    )
  );
end;
$$;

revoke all on function public.reserve_next_festival_id() from public;
grant execute on function public.reserve_next_festival_id() to service_role;

revoke all on function public.approve_festival_edit_submission(uuid, uuid, text, jsonb) from public;
revoke all on function public.approve_festival_create_submission(uuid, uuid, text, integer, jsonb) from public;

grant execute on function public.approve_festival_edit_submission(uuid, uuid, text, jsonb) to service_role;
grant execute on function public.approve_festival_create_submission(uuid, uuid, text, integer, jsonb) to service_role;
