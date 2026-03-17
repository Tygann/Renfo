-- Migration: require full address fields for create submissions and remove source-link requirement.
--
-- Existing rows may have been submitted before address/zip were required.
-- We mark the new check NOT VALID so it applies to new writes without failing
-- this migration on historical data.

alter table public.festival_create_submissions
  drop constraint if exists festival_create_submissions_required_fields_chk;

alter table public.festival_create_submissions
  add constraint festival_create_submissions_required_fields_chk
  check (
    nullif(trim(coalesce(proposed_festival ->> 'name', '')), '') is not null
    and nullif(trim(coalesce(proposed_festival ->> 'address', '')), '') is not null
    and nullif(trim(coalesce(proposed_festival ->> 'city', '')), '') is not null
    and nullif(trim(coalesce(proposed_festival ->> 'state', '')), '') is not null
    and nullif(trim(coalesce(proposed_festival ->> 'zip', '')), '') is not null
  ) not valid;
