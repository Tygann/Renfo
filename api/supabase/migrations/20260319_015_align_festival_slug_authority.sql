-- Migration: align festival slug generation with DB-owned name-first slugs.
--
-- Goals:
-- 1. Remove apostrophes before separator collapsing so "Richard's" -> "richards".
-- 2. Prefer festival-name as the primary slug base.
-- 3. Keep Supabase as the only slug authority and re-derive existing slugs consistently.

drop trigger if exists festivals_ensure_slug on public.festivals;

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
        replace(
          replace(
            replace(
              lower(btrim(coalesce(value, ''))),
              '''',
              ''
            ),
            chr(8217),
            ''
          ),
          chr(8216),
          ''
        ),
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
  v_name_city text := public.slugify_festival_text(
    concat_ws(
      '-',
      nullif(btrim(coalesce(p_name, '')), ''),
      nullif(btrim(coalesce(p_city, '')), '')
    )
  );
  v_name_city_state text := public.slugify_festival_text(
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
     and v_name_city is not null
     and v_name_city <> v_candidate
     and not exists (
       select 1
       from public.festivals
       where slug = v_name_city
         and id <> p_festival_id
     ) then
    return v_name_city;
  end if;

  if v_requested is null
     and v_name_city_state is not null
     and v_name_city_state <> v_candidate
     and v_name_city_state <> v_name_city
     and not exists (
       select 1
       from public.festivals
       where slug = v_name_city_state
         and id <> p_festival_id
     ) then
    return v_name_city_state;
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

do $$
declare
  r record;
  v_base text;
  v_name_city text;
  v_name_city_state text;
  v_candidate text;
  v_counter integer;
begin
  create temporary table if not exists temp_festival_slug_assignments (
    festival_id integer primary key,
    slug text not null unique
  ) on commit drop;

  delete from temp_festival_slug_assignments;

  for r in
    select id, name, city, state
    from public.festivals
    order by id asc
  loop
    v_base := coalesce(public.build_festival_slug_base(r.name, r.city, r.state), 'festival');
    v_name_city := public.slugify_festival_text(
      concat_ws(
        '-',
        nullif(btrim(coalesce(r.name, '')), ''),
        nullif(btrim(coalesce(r.city, '')), '')
      )
    );
    v_name_city_state := public.slugify_festival_text(
      concat_ws(
        '-',
        nullif(btrim(coalesce(r.name, '')), ''),
        nullif(btrim(coalesce(r.city, '')), ''),
        nullif(btrim(coalesce(r.state, '')), '')
      )
    );

    v_candidate := v_base;

    if exists (
      select 1
      from temp_festival_slug_assignments
      where slug = v_candidate
    ) then
      if v_name_city is not null
         and v_name_city <> v_candidate
         and not exists (
           select 1
           from temp_festival_slug_assignments
           where slug = v_name_city
         ) then
        v_candidate := v_name_city;
      elsif v_name_city_state is not null
            and v_name_city_state <> v_candidate
            and v_name_city_state <> v_name_city
            and not exists (
              select 1
              from temp_festival_slug_assignments
              where slug = v_name_city_state
            ) then
        v_candidate := v_name_city_state;
      elsif r.id is not null
            and not exists (
              select 1
              from temp_festival_slug_assignments
              where slug = concat_ws('-', v_base, r.id::text)
            ) then
        v_candidate := concat_ws('-', v_base, r.id::text);
      else
        v_counter := 2;
        loop
          v_candidate := concat_ws('-', v_base, v_counter::text);
          exit when not exists (
            select 1
            from temp_festival_slug_assignments
            where slug = v_candidate
          );
          v_counter := v_counter + 1;
        end loop;
      end if;
    end if;

    insert into temp_festival_slug_assignments (festival_id, slug)
    values (r.id, v_candidate);
  end loop;

  update public.festivals
  set slug = null
  where slug is not null;

  update public.festivals as f
  set slug = a.slug
  from temp_festival_slug_assignments as a
  where a.festival_id = f.id
    and f.slug is distinct from a.slug;
end;
$$;

create unique index if not exists festivals_slug_key
  on public.festivals (slug);

create trigger festivals_ensure_slug
before insert or update of slug on public.festivals
for each row
execute function public.ensure_festival_slug();
