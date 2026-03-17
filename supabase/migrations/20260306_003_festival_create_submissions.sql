-- Migration: add user-submitted new festival proposals with moderation workflow.
--
-- This keeps create submissions separate from edit submissions so each flow can
-- enforce focused validation and approval rules.

create table if not exists public.festival_create_submissions (
  id uuid primary key default gen_random_uuid(),
  submitted_by uuid not null references auth.users(id) on delete cascade,
  status public.festival_edit_status not null default 'pending',
  proposed_festival jsonb not null,
  submission_notes text,
  review_notes text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_festival_id integer references public.festivals(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint festival_create_submissions_proposed_festival_object_chk
    check (jsonb_typeof(proposed_festival) = 'object'),
  constraint festival_create_submissions_required_fields_chk
    check (
      nullif(trim(coalesce(proposed_festival ->> 'name', '')), '') is not null
      and nullif(trim(coalesce(proposed_festival ->> 'city', '')), '') is not null
      and nullif(trim(coalesce(proposed_festival ->> 'state', '')), '') is not null
      and (
        nullif(trim(coalesce(proposed_festival ->> 'website', '')), '') is not null
        or nullif(trim(coalesce(proposed_festival ->> 'placeId', '')), '') is not null
        or nullif(trim(coalesce(proposed_festival ->> 'tickets', '')), '') is not null
      )
    )
);

create index if not exists festival_create_submissions_submitted_by_idx
  on public.festival_create_submissions (submitted_by);

create index if not exists festival_create_submissions_status_idx
  on public.festival_create_submissions (status);

create index if not exists festival_create_submissions_created_festival_id_idx
  on public.festival_create_submissions (created_festival_id);

create index if not exists festival_create_submissions_pending_lookup_idx
  on public.festival_create_submissions (
    lower(trim(coalesce(proposed_festival ->> 'name', ''))),
    lower(trim(coalesce(proposed_festival ->> 'city', ''))),
    upper(trim(coalesce(proposed_festival ->> 'state', '')))
  )
  where status = 'pending';

create unique index if not exists festival_create_submissions_pending_unique_by_submitter_idx
  on public.festival_create_submissions (
    submitted_by,
    lower(trim(coalesce(proposed_festival ->> 'name', ''))),
    lower(trim(coalesce(proposed_festival ->> 'city', ''))),
    upper(trim(coalesce(proposed_festival ->> 'state', '')))
  )
  where status = 'pending';

create or replace function public.set_festival_create_submission_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.guard_festival_create_submission_update()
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
    new.submitted_by is distinct from old.submitted_by
    or new.proposed_festival is distinct from old.proposed_festival
    or new.submission_notes is distinct from old.submission_notes
    or new.review_notes is distinct from old.review_notes
    or new.reviewed_by is distinct from old.reviewed_by
    or new.reviewed_at is distinct from old.reviewed_at
    or new.created_festival_id is distinct from old.created_festival_id
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Only submission status can be changed when withdrawing.';
  end if;

  return new;
end;
$$;

drop trigger if exists festival_create_submissions_set_updated_at
  on public.festival_create_submissions;
create trigger festival_create_submissions_set_updated_at
before update on public.festival_create_submissions
for each row execute function public.set_festival_create_submission_updated_at();

drop trigger if exists festival_create_submissions_guard_update
  on public.festival_create_submissions;
create trigger festival_create_submissions_guard_update
before update on public.festival_create_submissions
for each row execute function public.guard_festival_create_submission_update();

alter table public.festival_create_submissions enable row level security;

drop policy if exists "festival_creates_submit_own" on public.festival_create_submissions;
create policy "festival_creates_submit_own"
on public.festival_create_submissions
for insert
to authenticated
with check (
  submitted_by = auth.uid()
  and status = 'pending'
  and created_festival_id is null
);

drop policy if exists "festival_creates_read_own_or_reviewer" on public.festival_create_submissions;
create policy "festival_creates_read_own_or_reviewer"
on public.festival_create_submissions
for select
to authenticated
using (
  submitted_by = auth.uid()
  or public.has_role('editor')
  or public.has_role('admin')
);

drop policy if exists "festival_creates_withdraw_own_pending" on public.festival_create_submissions;
create policy "festival_creates_withdraw_own_pending"
on public.festival_create_submissions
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

comment on table public.festival_create_submissions is
  'Pending and reviewed user-submitted proposals for creating new festival records.';

comment on column public.festival_create_submissions.proposed_festival is
  'JSON object containing proposed fields for a new festival, including required core identity and location fields.';

comment on column public.festival_create_submissions.created_festival_id is
  'Published festival id created from this submission when approved.';
