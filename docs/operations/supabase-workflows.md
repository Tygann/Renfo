# Supabase Workflows

## Public festival feed setup

This keeps Supabase as the source of truth while exposing a sanitized public read model through the Cloudflare Worker.

1. Create the public feed view in Supabase.
   - Run [api/supabase/migrations/20260305_001_public_festivals_feed.sql](../../api/supabase/migrations/20260305_001_public_festivals_feed.sql).
   - Also run [api/supabase/migrations/20260317_013_stable_festival_slug_support.sql](../../api/supabase/migrations/20260317_013_stable_festival_slug_support.sql) and [api/supabase/migrations/20260319_015_align_festival_slug_authority.sql](../../api/supabase/migrations/20260319_015_align_festival_slug_authority.sql) if you want stable `/f/<slug>` links with DB-owned slug generation.
2. Keep private/admin-only fields out of that public view.
3. Configure the worker vars documented in [api-runtime.md](api-runtime.md).
4. Deploy the worker for `*.renfo.app/api/*`.
5. The clients read `/api/festivals` once the worker is configured.

## Auth and submission workflows

The current client and worker flow supports:

- sign up / sign in / sign out
- browser session persistence
- automatic `public.profiles` bootstrap
- festival edit submissions
- festival create submissions
- reviewer/admin moderation flows
- `My Submissions`

Worker routes:

- `POST /api/festival-edits`
- `GET /api/festival-edits`
- `POST /api/festival-creates`
- `GET /api/festival-creates`
- `GET /api/admin/festival-edits?status=pending`
- `GET /api/admin/festival-creates?status=pending`
- `POST /api/admin/festival-edits/:submissionId/approve`
- `POST /api/admin/festival-edits/:submissionId/reject`
- `POST /api/admin/festival-creates/:submissionId/approve`
- `POST /api/admin/festival-creates/:submissionId/reject`

Request requirements:

- Send `Authorization: Bearer <access_token>`.
- Send JSON with `festivalId`, `proposedChanges`, and optional `submissionNotes`.

Example edit payload:

```json
{
  "festivalId": 31,
  "proposedChanges": {
    "dateBegin": "2026-04-04",
    "dateEnd": "2026-04-26",
    "timeBegin": "10:00:00",
    "timeEnd": "18:00:00",
    "website": "https://www.avalonfaire.com",
    "tickets": "https://www.avalonfaire.com/tickets"
  },
  "submissionNotes": "Confirmed dates and ticket link from the festival website."
}
```

Required migration sequence before enabling the submission and review workflows:

- [api/supabase/migrations/20260305_002_festival_editing_security_hardening.sql](../../api/supabase/migrations/20260305_002_festival_editing_security_hardening.sql)
- [api/supabase/migrations/20260306_003_festival_create_submissions.sql](../../api/supabase/migrations/20260306_003_festival_create_submissions.sql)
- [api/supabase/migrations/20260306_004_festival_create_required_fields_update.sql](../../api/supabase/migrations/20260306_004_festival_create_required_fields_update.sql)
- [api/supabase/migrations/20260309_005_fix_festivals_id_sequence.sql](../../api/supabase/migrations/20260309_005_fix_festivals_id_sequence.sql) when festival IDs were backfilled manually
- [api/supabase/migrations/20260309_006_festival_revision_log_create_submission_support.sql](../../api/supabase/migrations/20260309_006_festival_revision_log_create_submission_support.sql)
- [api/supabase/migrations/20260310_007_transactional_festival_review_workflows.sql](../../api/supabase/migrations/20260310_007_transactional_festival_review_workflows.sql)
- [api/supabase/migrations/20260310_008_edit_submission_clearing_support.sql](../../api/supabase/migrations/20260310_008_edit_submission_clearing_support.sql) if you want approved edits to clear optional fields
- [api/supabase/migrations/20260310_010_submission_asset_upload_support.sql](../../api/supabase/migrations/20260310_010_submission_asset_upload_support.sql) for moderated asset uploads
