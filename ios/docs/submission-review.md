# Native submission review

Settings → Review Submissions is available to signed-in editors and admins. It reuses the native submission list/detail screens and defaults to Pending. All, Approved, Rejected and Withdrawn filters are available across the complete history. The API remains authoritative for role checks, publication, asset promotion, schedule validation and conflicts.

## Reads and comparisons

`MySubmissionsService.submissions(reviewer: true)` reads all pages from `/api/admin/festival-edits`, `/api/admin/festival-creates` and `/api/v1/admin/schedule-submissions` with the same scoped token. Edit/create collections explicitly request `status=all`; schedule collections omit status to include all records. Embedded schedules remain inside their parent edit. Cards show contributor identity when supplied by the API.

Reviewer details include published/proposed listing comparisons from a fresh `/api/festivals` response. A stale fallback feed cannot enable approval. Schedule comparisons load every page of published seasons, check a consistent `scheduleVersion`, and load the proposal's target season's opening days. Calendar fields are displayed without converting to the device timezone. A new-season proposal lists existing published seasons. Missing targets or mismatched proposal versions show a warning and disable approval; reject remains available.

Approval requires a loaded comparison. Backend version checks still prevent races after the comparison loads. The client never rewrites a proposal's expected version. Current and proposed schedules are available in native screens, including statuses, cancellations, hours, restrictions and sources.

## Actions and uncertainty

Approve & Publish and Reject open a native confirmation before sending a request. The only JSON field is `reviewNotes`, limited to 2000 UTF-16 units to match the API. Routes:

- `/api/admin/festival-edits/{uuid}/{approve|reject}`
- `/api/admin/festival-creates/{uuid}/{approve|reject}`
- `/api/v1/admin/schedule-submissions/{uuid}/{approve|reject}`

A successful response must identify the selected submission and resulting status. The store blocks overlapping actions, updates status after confirmed success, and reloads the queue. Human-readable API conflict messages are retained. After an uncertain/error response, another POST is blocked until a successful queue read confirms current status; notes remain available while the reviewer refreshes and rechecks the comparison. There is no automatic POST retry or bulk approval.

Tokens are account-scoped and revalidated after requests. Account changes invalidate old results. Role revocation clears the reviewer list and closes reviewer details; API authorization applies even if a cached client role is stale.

## Verification

`./ios/scripts/test-review-submissions.sh` runs 13 grouped checks against intercepted requests: queue routes/status scope, all six action contracts, conflict/permission errors, malformed success, duplicate-action blocking, uncertain outcomes, account races, published calendar/constraint fidelity, stale/missing seasons, comparison pagination version drift, listing/new-festival baselines stale feed rejection and revoked-access cache clearing.

The existing personal-history, account, schedule, proposal and badge/check-in suites also pass. A normally signed simulator build is warning-free. Live read-only checks covered the reviewer Settings entry, pending queue/contributor names, listing comparison expansion and native approval confirmation (canceled). Real review requests were not sent; successful/rejected/conflicting mutations and rich schedule cases were verified with fixtures.

The final regression pass confirmed festival list/detail loading, logo and map images, live weather, unchanged map controls and retained sign-in. All 60 grouped contract/regression checks passed.
