-- Migration: festival editing schema + security hardening.
-- This is designed for the current Renfo UI, where users open a detail panel
-- from the map/list and submit changes from that panel rather than navigating
-- to dedicated festival pages.
--
-- Goals:
-- 1. Keep `public.festivals` as the published source of truth.
-- 2. Store user-submitted edits separately until reviewed.
-- 3. Apply approved changes through a server-side workflow later
--    (Cloudflare Worker with a secret key), not directly from the browser.
--
-- Assumptions to verify before running:
-- - You already have `public.festivals(id ...)`.
-- - You plan to use Supabase Auth, which provides `auth.users(id)`.
-- - `gen_random_uuid()` is available in your database. If not, enable pgcrypto.
--
-- Account data ownership in this migration:
-- - `auth.users` is the canonical source for login identity/email.
-- - `public.profiles` stores app profile data (username, role, and optional
--   mirrored email for convenience).
-- - Username uniqueness is enforced case-insensitively in `public.profiles`.

create extension if not exists pgcrypto;

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'festival_edit_status'
      and n.nspname = 'public'
  ) then
    create type public.festival_edit_status as enum (
      'pending',
      'approved',
      'rejected',
      'withdrawn'
    );
  end if;
end
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text,
  email text,
  role text not null default 'user',
  created_at timestamptz not null default now(),
  modified timestamptz not null default now()
);

alter table public.profiles
  add column if not exists username text;

alter table public.profiles
  add column if not exists email text;

alter table public.profiles
  add column if not exists role text not null default 'user';

alter table public.profiles
  add column if not exists modified timestamptz not null default now();

-- If an older migration added a case-sensitive unique constraint on username,
-- drop it so the case-insensitive index below is the single source of truth.
alter table public.profiles
  drop constraint if exists profiles_username_key;

-- Abort with a clear message if data cleanup is needed before enforcing
-- case-insensitive uniqueness.
do $$
begin
  if exists (
    select 1
    from (
      select lower(trim(username)) as normalized_username, count(*) as entry_count
      from public.profiles
      where username is not null
        and trim(username) <> ''
      group by 1
      having count(*) > 1
    ) duplicate_usernames
  ) then
    raise exception
      'Cannot enforce case-insensitive username uniqueness because duplicate usernames exist after lower(trim(...)) normalization.';
  end if;
end
$$;

create unique index if not exists profiles_username_ci_unique_idx
  on public.profiles ((lower(trim(username))))
  where username is not null and trim(username) <> '';

-- Optional mirror-email lookup index. Keep email authority in auth.users.
create index if not exists profiles_email_ci_lookup_idx
  on public.profiles ((lower(trim(email))))
  where email is not null and trim(email) <> '';

create table if not exists public.festival_edit_submissions (
  id uuid primary key default gen_random_uuid(),
  festival_id integer not null references public.festivals(id) on delete cascade,
  submitted_by uuid not null references auth.users(id) on delete cascade,
  status public.festival_edit_status not null default 'pending',
  proposed_changes jsonb not null,
  submission_notes text,
  review_notes text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint festival_edit_submissions_proposed_changes_object_chk
    check (jsonb_typeof(proposed_changes) = 'object')
);

create table if not exists public.festival_revision_log (
  id uuid primary key default gen_random_uuid(),
  festival_id integer not null references public.festivals(id) on delete cascade,
  submission_id uuid references public.festival_edit_submissions(id) on delete set null,
  changed_by uuid references auth.users(id) on delete set null,
  previous_values jsonb not null,
  applied_values jsonb not null,
  created_at timestamptz not null default now(),
  constraint festival_revision_log_previous_values_object_chk
    check (jsonb_typeof(previous_values) = 'object'),
  constraint festival_revision_log_applied_values_object_chk
    check (jsonb_typeof(applied_values) = 'object')
);

create index if not exists festival_edit_submissions_festival_id_idx
  on public.festival_edit_submissions (festival_id);

create index if not exists festival_edit_submissions_submitted_by_idx
  on public.festival_edit_submissions (submitted_by);

create index if not exists festival_edit_submissions_status_idx
  on public.festival_edit_submissions (status);

create index if not exists festival_revision_log_festival_id_idx
  on public.festival_revision_log (festival_id);

create or replace function public.set_festival_edit_submission_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.set_profile_modified()
returns trigger
language plpgsql
as $$
begin
  new.modified = now();
  return new;
end;
$$;

create or replace function public.has_role(required_role text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and lower(trim(coalesce(p.role, ''))) = lower(trim(required_role))
  );
$$;

do $$
begin
  if exists (
    select 1
    from public.profiles
    where lower(trim(coalesce(role, ''))) not in ('user', 'editor', 'admin')
  ) then
    raise exception
      'Cannot enforce profile role constraints because unexpected role values exist.';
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
    where c.conname = 'profiles_role_allowed_chk'
      and t.relname = 'profiles'
      and n.nspname = 'public'
  ) then
    alter table public.profiles
      add constraint profiles_role_allowed_chk
      check (lower(trim(coalesce(role, ''))) in ('user', 'editor', 'admin'));
  end if;
end
$$;

create or replace function public.guard_profile_role_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'Profile id cannot be changed.';
  end if;

  if
    new.role is distinct from old.role
    and auth.role() <> 'service_role'
    and not public.has_role('admin')
  then
    raise exception 'Only admins can change profile roles.';
  end if;

  return new;
end;
$$;

create or replace function public.guard_festival_edit_submission_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if
    auth.role() = 'service_role'
    or public.has_role('editor')
    or public.has_role('admin')
  then
    return new;
  end if;

  if old.submitted_by <> auth.uid() then
    raise exception 'Only the submission owner can modify this row.';
  end if;

  if old.status <> 'pending' then
    raise exception 'Only pending submissions can be withdrawn.';
  end if;

  if new.status <> 'withdrawn' then
    raise exception 'Pending submissions can only be changed to withdrawn.';
  end if;

  if
    new.festival_id is distinct from old.festival_id
    or new.submitted_by is distinct from old.submitted_by
    or new.proposed_changes is distinct from old.proposed_changes
    or new.submission_notes is distinct from old.submission_notes
    or new.review_notes is distinct from old.review_notes
    or new.reviewed_by is distinct from old.reviewed_by
    or new.reviewed_at is distinct from old.reviewed_at
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Only submission status can be changed when withdrawing.';
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_set_modified on public.profiles;
create trigger profiles_set_modified
before update on public.profiles
for each row execute function public.set_profile_modified();

drop trigger if exists profiles_guard_role_update on public.profiles;
create trigger profiles_guard_role_update
before update on public.profiles
for each row execute function public.guard_profile_role_update();

drop trigger if exists festival_edit_submissions_set_updated_at
  on public.festival_edit_submissions;
create trigger festival_edit_submissions_set_updated_at
before update on public.festival_edit_submissions
for each row execute function public.set_festival_edit_submission_updated_at();

drop trigger if exists festival_edit_submissions_guard_update
  on public.festival_edit_submissions;
create trigger festival_edit_submissions_guard_update
before update on public.festival_edit_submissions
for each row execute function public.guard_festival_edit_submission_update();

alter table public.profiles enable row level security;
alter table public.festival_edit_submissions enable row level security;
alter table public.festival_revision_log enable row level security;

drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
on public.profiles
for select
to authenticated
using (
  id = auth.uid()
  or public.has_role('admin')
);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
on public.profiles
for insert
to authenticated
with check (
  id = auth.uid()
  and lower(trim(coalesce(role, 'user'))) = 'user'
);

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
on public.profiles
for update
to authenticated
using (
  id = auth.uid()
  or public.has_role('admin')
)
with check (
  id = auth.uid()
  or public.has_role('admin')
);

drop policy if exists "festival_edits_submit_own" on public.festival_edit_submissions;
create policy "festival_edits_submit_own"
on public.festival_edit_submissions
for insert
to authenticated
with check (
  submitted_by = auth.uid()
  and status = 'pending'
);

drop policy if exists "festival_edits_read_own_or_reviewer" on public.festival_edit_submissions;
create policy "festival_edits_read_own_or_reviewer"
on public.festival_edit_submissions
for select
to authenticated
using (
  submitted_by = auth.uid()
  or public.has_role('editor')
  or public.has_role('admin')
);

drop policy if exists "festival_edits_withdraw_own_pending" on public.festival_edit_submissions;
create policy "festival_edits_withdraw_own_pending"
on public.festival_edit_submissions
for update
to authenticated
using (
  submitted_by = auth.uid()
  and status = 'pending'
)
with check (
  submitted_by = auth.uid()
  and status = 'withdrawn'
);

drop policy if exists "festival_revisions_read_reviewer" on public.festival_revision_log;
create policy "festival_revisions_read_reviewer"
on public.festival_revision_log
for select
to authenticated
using (
  public.has_role('editor')
  or public.has_role('admin')
);

comment on table public.festival_edit_submissions is
  'Pending and reviewed user-submitted changes for festival data.';

comment on table public.festival_revision_log is
  'Audit trail of approved festival changes applied to the published table.';

comment on column public.profiles.role is
  'Single source of truth for app permissions. Recommended values: user, editor, admin.';

comment on column public.profiles.email is
  'Optional mirror of auth.users.email for app read models. auth.users remains canonical.';

comment on column public.festival_edit_submissions.proposed_changes is
  'JSON object containing only the fields being changed, for example dateBegin, dateEnd, website, tickets, or description.';
