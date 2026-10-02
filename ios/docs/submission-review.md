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

A successful response must identify the selected submission and resulting status. The store blocks overlapping actions, updates status after confirmed success, and reloads the queue. Human-readable API conflict messages are retained. After an uncertain/error response, another POST is blocked until a successful queue read confirms current status; notes remain available while the reviewer refreshes and rechecks the comparison. There is no automatic POST retry.

Tokens are account-scoped and revalidated after requests. Account changes invalidate old results. Role revocation clears the reviewer list and closes reviewer details; API authorization applies even if a cached client role is stale.

## Queue filters and bulk approval

The reviewer queue has native status/type/contributor pickers, pending and status counts, festival-name search, and newest/oldest/recently-reviewed sorting. Contributors are keyed by API user ID; duplicate display names remain separate. Counts reflect type and contributor filters, while search only narrows visible results.

Select enters native multi-selection for pending proposals. Select All Matching includes only the visible filtered pending proposals. Review & Approve opens a separate sheet with read-only proposal details, optional shared reviewer notes, fresh published comparison checks, and a publication confirmation. Multiple edits or schedules for the same festival cannot be approved together; approve one, refresh, then reassess the others.

The client sends sequential batches of at most five items to `/api/admin/submissions/approve-batch`, each containing the original proposal type/id and `reviewNotes`. The backend applies publication rules. Each response must contain matching results for every requested item. Confirmed approvals update local statuses; individual failures retain their API messages. A failed or malformed batch response marks its results uncertain and leaves later batches unattempted. No POST is automatically retried. Results show confirmed approvals, attention items, and current statuses after a queue refresh. Failed refreshes keep approval locked.

Dismissing or canceling preparation invalidates its readiness. Account changes discard delayed results and stop subsequent requests; revoked access clears the private queue. Active publication disables dismissal and overlapping review actions.

## Verification

Run `./ios/scripts/test-bulk-review.sh` for 11 grouped intercepted-request checks covering contributor/filter identity, overlapping targets, dismissal/task cancellation, stale comparisons, batch sizes/routes/auth, mixed results, repeat-action blocking, uncertainty, failed refresh, malformed success, account races, permission loss and UTF-16 note limits. No live approvals are sent by these tests.

The seven existing contract/regression suites also passed, for 84 grouped checks in total. The normally signed simulator build passed without warnings. Read-only simulator checks confirmed retained sign-in, contributor filtering, pending counts, native selection and Select All, the review sheet, and disabled approval for overlapping festival proposals. Festival list/detail loading, logo/map images, live weather and existing map controls also passed the regression check. Successful publication and partial-result behavior were verified through store/service fixtures; the bulk results screen was not visually exercised with live writes. Real proposals were not published during QA.

## Settings pending count

Settings shows a secondary trailing pending total beside Review Submissions for editors/admins. `PendingReviewCountStore` keeps only an optional count in memory, scoped to the current reviewer account. Successful reads are cached for 60 seconds, concurrent reads share one request, and a complete queue refresh replaces the count and cancels older count requests. The API currently has no aggregate count endpoint, so a count read uses the existing paginated reviewer contracts for edits, creates and schedules; it does not silently truncate history.

Individual and bulk review requests invalidate the count before publication. Their subsequent successful queue refresh supplies the new total. Sign-out, account changes and loss of reviewer role clear the count and invalidate delayed completions. Failed reads hide the count rather than displaying zero; a later Settings visit or foreground refresh can retry. The cache refreshes on Settings entry and foreground activation, without polling.

`./ios/scripts/test-pending-review-count.sh` covers guest reads, pending-only totals, coalescing, expiry, fresh queue replacement versus older reads, account/role changes and retryable failures. The individual review contract test also verifies that a queue read populates the Settings count and a review action invalidates it. These tests use fixtures and send no real review requests.

The count, history, individual-review and bulk-review suites passed (37 grouped checks), and the normally signed simulator build passed without warnings. Read-only simulator checks confirmed that Settings displayed two pending submissions, matched the queue, and retained the count on return. Profile imagery, festival detail/logo, weather, and festival map loading also passed. Physical-device testing remains deferred.
