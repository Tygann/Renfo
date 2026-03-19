# Festival Editing Architecture

This document defines the recommended next phase for Renfo festival editing.
It is intentionally designed around the current UI: a map/list page with a
detail panel for the selected festival.

## Goals

- Keep anonymous festival browsing fast and cacheable through `GET /api/festivals`.
- Do not let browsers write directly to `public.festivals`.
- Support user accounts later without redesigning the data flow.
- Keep moderation, rollback, and auditing from the start.

## Recommended model

Use separate read and write paths.

- Public reads:
  - `GET /api/festivals`
  - Cached at the Cloudflare edge.
  - Reads the published festival data only.
- Authenticated writes:
  - Users submit proposed changes.
  - Proposed changes are stored in `festival_edit_submissions`.
  - Approved changes are applied server-side to `public.festivals`.

This keeps the public site simple while avoiding direct live edits from the browser.

## Identifiers

Use both `id` and `slug`, but for different purposes.

- `id`
  - Internal database identifier.
  - Use for edit submissions, approvals, and writes.
  - Treat this as the authoritative key.
- `slug`
  - Public-friendly identifier.
  - Useful later for dedicated festival pages or `GET /api/festivals/:slug`.
  - Keep it available, but do not depend on it for writes.

For the current panel-based UI, `id` is enough to power editing.

## Current-UI flow

With the current UI, the editing flow should work like this:

1. The page loads all public festival data from `/api/festivals`.
2. The user opens a festival detail panel.
3. If the user is allowed to suggest changes, show an `Edit` or `Suggest Edit` action inside that panel.
4. The edit form is pre-filled from the already loaded festival object.
5. Submitting the form creates a row in `festival_edit_submissions`.
6. An admin or editor reviews the submission.
7. Approval applies the changes to `public.festivals`.
8. The festivals cache is purged or bypassed so the public site updates quickly.

No dedicated festival page is required for any of the above.

## API shape

Recommended near-term endpoints:

- `GET /api/festivals`
  - Existing public read endpoint.
- `POST /api/festival-edits`
  - Authenticated.
  - Creates a pending edit submission.
- `GET /api/my/festival-edits`
  - Authenticated.
  - Returns the current user's submissions.
- `GET /api/admin/festival-edits?status=pending`
  - Authenticated admin/editor only.
  - Returns submissions for review.
- `POST /api/admin/festival-edits/:submissionId/approve`
  - Authenticated admin/editor only.
  - Applies approved fields to `public.festivals`.
- `POST /api/admin/festival-edits/:submissionId/reject`
  - Authenticated admin/editor only.
  - Marks the submission rejected.

Optional later:

- `GET /api/festivals/:slug`
  - Useful only if you add dedicated festival routes or lighter single-record reads.

## Submission payload

Do not send the entire festival object back for editing unless you actually need to.
Prefer a partial payload that includes only changed fields.

Example submission payload:

```json
{
  "festivalId": 31,
  "proposedChanges": {
    "dateBegin": "2026-04-04",
    "dateEnd": "2026-04-26",
    "website": "https://www.avalonfaire.com",
    "tickets": "https://www.avalonfaire.com/tickets"
  },
  "submissionNotes": "Confirmed dates and ticket link from the festival website."
}
```

Why partial changes are better:

- easier review
- simpler audit history
- lower risk of overwriting unrelated fields

## Moderation and permissions

Do not let normal authenticated users update `public.festivals` directly.

Recommended roles:

- `user`
  - can browse public data
  - can submit edits
  - can view their own submissions
- `editor`
  - can review submissions
  - can approve or reject submissions
- `admin`
  - same as editor, plus role/user management

Use `public.profiles.role` as the single source of truth for those permissions.
Renfo already has a live `profiles` table, so introducing a second role table
creates drift risk for the website and iOS app. The SQL scaffold treats role
checks case-insensitively so existing values like `User` and `Admin` continue
to work, but lowercase values are the cleaner long-term standard.

Even trusted editors should normally approve through the submission workflow first.
You can add an expedited admin-only path later if needed.

## Cache refresh

Right now `/api/festivals` is edge-cached for a short TTL.
That means approved changes can take up to the cache TTL to appear unless you clear the cache.

Best practice after approval:

- approve the submission
- update `public.festivals`
- purge or bypass the `/api/festivals` cache immediately

That can be implemented later as:

- a secret internal purge endpoint, or
- an approval endpoint that clears the cache as part of the same workflow

## Why not direct browser writes to Supabase?

Direct client writes create more long-term risk:

- harder permission boundaries
- more logic in RLS alone
- weaker validation and moderation workflow
- harder cache invalidation
- harder to maintain an audit trail

Using your Cloudflare Worker for write operations keeps the policy and validation surface in one place.

## Database scaffolding

The matching Supabase migration is:

- `api/supabase/migrations/20260305_002_festival_editing_security_hardening.sql`

That template adds:

- `profiles`
- `profiles.role`-based RLS helpers and policies
- `festival_edit_submissions`
- `festival_revision_log`
- RLS policies for submitters and reviewers

## Recommended next implementation order

1. Add Supabase Auth and create `profiles` on signup.
2. Add the edit-submission tables and RLS.
3. Add an authenticated `POST /api/festival-edits` worker route.
4. Add a simple `Suggest Edit` button and modal inside the existing detail panel.
5. Add an admin review screen and approval endpoints.
6. Add cache purge on approval.
