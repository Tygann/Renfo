-- Migration: let the audit log reference new-festival submissions separately
-- from edit submissions.

alter table public.festival_revision_log
  add column if not exists create_submission_id uuid
    references public.festival_create_submissions(id) on delete set null;

create index if not exists festival_revision_log_create_submission_id_idx
  on public.festival_revision_log (create_submission_id);

comment on column public.festival_revision_log.create_submission_id is
  'Approved create-submission row that produced this published festival change.';
