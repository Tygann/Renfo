-- Migration: stable public festival slug support.
--
-- Goals:
-- 1. Make festival slugs a real persisted field on public.festivals.
-- 2. Backfill missing/legacy slugs to a name-based format instead of state+abbreviation.
-- 3. Keep new festival inserts consistent without relying on the read view to derive slugs.

alter table public.festivals
  add column if not exists slug text;

comment on column public.festivals.slug is
  'Stable public-facing slug used for shareable festival URLs.';

create or replace function public.slugify_festival_text(value text)
returns text
language sql
immutable
set search_path = public
as $$
  select nullif(
    trim(
      both '-'
      from regexp_replace(
        lower(btrim(coalesce(value, ''))),
        '[^a-z0-9]+',
        '-',
        'g'
      )
    ),
    ''
  );
$$;

create or replace function public.build_festival_slug_base(
  p_name text,
  p_city text,
  p_state text
)
returns text
language sql
immutable
set search_path = public
as $$
  select coalesce(
    public.slugify_festival_text(
      concat_ws(
        '-',
        nullif(btrim(coalesce(p_name, '')), ''),
        nullif(btrim(coalesce(p_state, '')), '')
      )
    ),
    public.slugify_festival_text(nullif(btrim(coalesce(p_name, '')), '')),
    public.slugify_festival_text(
      concat_ws(
        '-',
        nullif(btrim(coalesce(p_city, '')), ''),
        nullif(btrim(coalesce(p_state, '')), '')
      )
    ),
    public.slugify_festival_text(nullif(btrim(coalesce(p_city, '')), '')),
    public.slugify_festival_text(nullif(btrim(coalesce(p_state, '')), '')),
    'festival'
  );
$$;

create or replace function public.resolve_festival_slug(
  p_festival_id integer,
  p_desired_slug text,
  p_name text,
  p_city text,
  p_state text
)
returns text
language plpgsql
stable
set search_path = public
as $$
declare
  v_requested text := public.slugify_festival_text(p_desired_slug);
  v_base text := coalesce(
    public.slugify_festival_text(p_desired_slug),
    public.build_festival_slug_base(p_name, p_city, p_state),
    'festival'
  );
  v_extended text := public.slugify_festival_text(
    concat_ws(
      '-',
      nullif(btrim(coalesce(p_name, '')), ''),
      nullif(btrim(coalesce(p_city, '')), ''),
      nullif(btrim(coalesce(p_state, '')), '')
    )
  );
  v_candidate text;
  v_counter integer := 2;
begin
  v_candidate := v_base;
  if not exists (
    select 1
    from public.festivals
    where slug = v_candidate
      and id <> p_festival_id
  ) then
    return v_candidate;
  end if;

  if v_requested is null
     and v_extended is not null
     and v_extended <> v_candidate
     and not exists (
       select 1
       from public.festivals
       where slug = v_extended
         and id <> p_festival_id
     ) then
    return v_extended;
  end if;

  if p_festival_id is not null then
    v_candidate := concat_ws('-', v_base, p_festival_id::text);
    if not exists (
      select 1
      from public.festivals
      where slug = v_candidate
        and id <> p_festival_id
    ) then
      return v_candidate;
    end if;
  end if;

  loop
    v_candidate := concat_ws('-', v_base, v_counter::text);
    exit when not exists (
      select 1
      from public.festivals
      where slug = v_candidate
        and id <> p_festival_id
    );
    v_counter := v_counter + 1;
  end loop;

  return v_candidate;
end;
$$;

create or replace function public.ensure_festival_slug()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.slug := public.resolve_festival_slug(
    new.id,
    new.slug,
    new.name,
    new.city,
    new.state
  );
  return new;
end;
$$;

drop trigger if exists festivals_ensure_slug on public.festivals;

create trigger festivals_ensure_slug
before insert or update of slug on public.festivals
for each row
execute function public.ensure_festival_slug();

do $$
declare
  r record;
begin
  for r in
    select id, slug, name, city, state
    from public.festivals
    order by id desc
  loop
    update public.festivals
    set slug = public.resolve_festival_slug(r.id, r.slug, r.name, r.city, r.state)
    where id = r.id;
  end loop;
end
$$;

create unique index if not exists festivals_slug_key
  on public.festivals (slug);

drop view if exists public.public_festivals_feed;

create view public.public_festivals_feed as
select
  f.id,
  nullif(trim(f.slug), '') as slug,
  f.x,
  f.zip,
  f.city,
  f.name,
  f.email,
  f.phone,
  f.state,
  f.address,
  f.status,
  f."dateEnd",
  f."placeID",
  f.tickets,
  f."timeEnd",
  f.website,
  f.youtube,
  f.facebook,
  f.latitude,
  f.modified,
  f."dateBegin",
  f.instagram,
  f.longitude,
  f."stateName",
  f."timeBegin",
  f.attendance,
  f.description,
  f.established,
  f.abbreviation,
  f.discontinued,
  f."lostAndFound",
  f."logoKey",
  f."mapKey",
  f."campKey"
from public.festivals as f
where coalesce(f.is_published, true) = true;

grant select on public.public_festivals_feed to anon, authenticated;

comment on view public.public_festivals_feed is
  'Sanitized public festival feed consumed by the Renfo Cloudflare Worker.';
