-- Migration: add explicit published asset keys for festival media.
--
-- Goals:
-- 1. Stop relying on inferred asset filenames in the frontend.
-- 2. Expose canonical published asset keys through the public feed.
-- 3. Leave room for future R2-backed asset uploads and review workflows.

alter table public.festivals
  add column if not exists "logoKey" text,
  add column if not exists "mapKey" text,
  add column if not exists "campKey" text;

comment on column public.festivals."logoKey" is
  'Published R2 object key for the festival logo asset.';

comment on column public.festivals."mapKey" is
  'Published R2 object key for the festival map asset.';

comment on column public.festivals."campKey" is
  'Published R2 object key for the festival campground map asset.';

drop view if exists public.public_festivals_feed;

create view public.public_festivals_feed as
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
  f."lostAndFound",
  f."logoKey",
  f."mapKey",
  f."campKey"
from public.festivals as f
where coalesce(f.is_published, true) = true;

grant select on public.public_festivals_feed to anon, authenticated;

comment on view public.public_festivals_feed is
  'Sanitized public festival feed consumed by the Renfo Cloudflare Worker.';
