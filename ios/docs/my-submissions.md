# My Submissions

Settings → My Submissions is a native SwiftUI history of the signed-in user's suggestions. The status picker includes All, Pending, Approved, Rejected and Withdrawn. Pull to refresh or return to the foreground to reload. Details use the original web client's Festival, Contact, Details, Location, Resources, Social and About groups, with additional fields preserved for historical/future proposals.

## API contracts

`MySubmissionsService` performs authenticated GETs only:

- `/api/festival-edits?limit=100&offset=…` returns a camel-case array, including any embedded `scheduleProposal`.
- `/api/festival-creates?limit=100&offset=…` returns the same listing format for new festivals.
- `/api/v1/schedule-submissions?limit=100&offset=…` returns snake-case rows inside `{ items, nextOffset }`. The API excludes children of unified edit submissions, preventing duplicate schedule cards.

Read every page before publishing history. Array listings continue by 100 until a short page; schedules follow `nextOffset`. Repeating pages or non-increasing offsets fail with a retry state. Merge using submission kind plus ID, sort newest first, and filter locally across the complete history. If one source fails, show the error rather than treating it as an empty history.

Details show proposed listing fields, season fields, expandable opening days and evidence, submission notes, reviewer notes and timestamps. Calendar dates and opening times use the existing festival-local formatting helpers; no device-timezone conversion is applied to raw festival dates/hours. My Submissions remains a read-only history. Editors/admins use Settings → Review Submissions for comparisons and moderation; see `submission-review.md`.

Attachments use `/api/submission-assets/{edit|create}/{uuid}/{logo|map|camp}` with the scoped bearer token and native image preview. Match the API preview path to the selected submission before requesting; credentials never follow an arbitrary preview URL. Previews are held in screen state, not persisted.

## Account and request lifecycle

The feature owns its store. Settings keys the destination by signed-in user ID so account changes recreate the navigation content. The store validates the same account's current session before and after reads, rejects cancellation and superseded results, and clears history when the account changes. No tokens or personal login credentials are stored by this feature.

## Verification

Run `./ios/scripts/test-my-submissions.sh` from the repo root. Nine grouped checks cover all endpoint shapes and statuses, pagination, scoped identities, proposal fidelity, error/retry/empty states, account revalidation, clearing and cancellation races, authenticated preview routing and malformed responses. Requests are intercepted; tests do not submit, review or alter real records.

A normally signed simulator build passed without warnings. Live checks covered Settings entry, signed-in history, approved/rejected filters, empty filtered state, and pending/approved metadata details. Rich embedded schedules, reviewer notes and attachment contracts were fixture-tested; a schedule-rich detail also has a SwiftUI preview. No live submissions or review decisions were created during verification.

The regression pass also confirmed festival list/detail loading, logo/map images, visible weather, map controls and retained sign-in. Existing account, schedule, proposal and badge/check-in contract suites passed.

Submission list rows and the detail status row explicitly align native separators to the leading content edge, preventing nested status labels from shortening them. Both separator layouts were visually verified in Simulator.
