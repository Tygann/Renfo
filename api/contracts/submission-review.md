# Submission review

The existing admin edit/create list routes accept `status`, `limit` (1–100,
default 50), and `offset` (nonnegative safe integer, default 0). Responses remain
arrays for compatibility with existing clients. Results use descending
`created_at,id` ordering. The web review queue requests pages of 100 until it
receives a short page, displaying the complete queue rather than limiting the
screen to 50 submissions. Schedule review lists already support full pagination.

The authenticated user edit/create list routes also accept `limit` and `offset`.
User create results use descending `created_at,id` ordering and validate offsets
as nonnegative safe integers. Responses remain arrays; the authenticated user
continues to scope every query. My Submissions loads all pages for status counts
and local festival-name search. Existing clients that omit offset still receive
the first page.

`POST /api/admin/submissions/approve-batch` requires an authenticated editor or
admin. Send `{ "items": [{ "type": "edit", "id": "<uuid>", "reviewNotes": "..." }] }`.
Types are `edit`, `create`, or `schedule`; IDs must be canonical lowercase UUIDs.
Notes are optional and at most 2000 characters. Batches contain 1–5 unique
type/ID pairs. Invalid batches return 400 before any approval runs.

The response is `{ "results": [{ "type": "edit", "id": "<uuid>",
"approved": true, "message": null }] }`. Results follow request order. Individual
conflicts or failures return `approved: false` with a message, while processing
continues. A valid batch returns 200 even if individual items fail. Authorization
failures use the existing reviewer authorization response.

Every item goes through its existing individual approval workflow, retaining
pending-state checks, asset promotion/rollback, reviewer attribution, revision
history, schedule version checks, transactional listing/schedule approval, and
feed invalidation. Each item is independent; the batch is not one transaction.
If a network request fails, refresh before retrying: some items may already have
published. Already reviewed submissions cannot be approved again.

The web client freezes selected IDs and notes before confirmation, processes
batches sequentially, and refreshes once after processing. It blocks selections
with multiple proposals for the same festival or an unavailable/stale schedule
comparison. Failed pending items retain their notes and are reselected. New
arrivals are never added to an approval already in progress. The source menu filters All or an actual submitter without selecting items.
Select mode reveals pending-item selectors and a pinned approval bar. Select all
selects pending items matching the source filter, including items below the viewport.
Changing source filters or canceling selection clears the selected IDs and preserves
reviewer notes. Individual decisions are shown during normal browsing. Bot identity
uses the established Renfo Bot user ID. iOS keeps its existing individual review
behavior and is unaffected by the additive endpoint and optional pagination.
