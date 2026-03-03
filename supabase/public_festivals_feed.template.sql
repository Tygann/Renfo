-- Template for the read-only public feed used by GET /api/festivals.
-- Adjust the source table name and any source column names that differ
-- from your current schema before running this in the Supabase SQL editor.
--
-- Goals:
-- 1. Keep Supabase as the source of truth.
-- 2. Expose only public festival fields through a dedicated view.
-- 3. Keep internal-only columns (for example notes, moderation flags)
--    out of the public API contract.
--
-- Optional source-table prep if you do not already have these columns:
-- alter table public.festivals
--   add column if not exists slug text;
--
-- alter table public.festivals
--   add column if not exists is_published boolean not null default true;
--
-- Optional first-pass slug backfill:
-- update public.festivals
-- set slug = lower(
--   trim(
--     both '-'
--     from concat_ws(
--       '-',
--       nullif(trim(state), ''),
--       nullif(trim(abbreviation), '')
--     )
--   )
-- )
-- where coalesce(nullif(trim(slug), ''), '') = ''
--   and coalesce(nullif(trim(state), ''), '') <> ''
--   and coalesce(nullif(trim(abbreviation), ''), '') <> '';

create or replace view public.public_festivals_feed as
select
  f.id,
  coalesce(
    nullif(trim(f.slug), ''),
    lower(
      trim(
        both '-'
        from concat_ws(
          '-',
          nullif(trim(f.state), ''),
          nullif(trim(f.abbreviation), '')
        )
      )
    )
  ) as slug,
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
  f."lostAndFound"
from public.festivals as f
where coalesce(f.is_published, true) = true;

grant select on public.public_festivals_feed to anon, authenticated;

comment on view public.public_festivals_feed is
  'Sanitized public festival feed consumed by the Renfo Cloudflare Worker.';
