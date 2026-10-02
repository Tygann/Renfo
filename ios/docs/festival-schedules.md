# Festival schedules on iOS

Festival detail uses a native SwiftUI disclosure on its date overview. It selects the ongoing or nearest upcoming scheduled season, falling back to the latest reviewed past season. Season eligibility uses the festival timezone; calendar dates and local opening hours never convert through the device timezone.

The disclosure appears for themes, special events, restrictions, exceptional statuses, changing hours or gaps between opening days. Consecutive single-day openings group only when their displayed details match. Cancelled days remain separate. Reviewed past schedules are labelled as past, incomplete schedules retain an announcement note, and failed reads offer Retry. All API pages are read. Ticket links accept HTTP and HTTPS only.

## Editing and submission

Edit Festival exposes Season & Opening Days in place of the old flat date/time fields. The native form supports selecting an existing season or creating a run; season bounds, status, coverage, timezone and tickets; individual openings, hours, themes, icons, admission restrictions and cancellation; source evidence and reviewer notes. Unknown dates/hours remain unset. Dates and local time pickers use UTC as a stable formatting container, not as the venue timezone. Enter the venue's IANA identifier in Timezone.

All pages of seasons/openings are loaded before editing. The original aggregate schedule version, season target, year, tickets and every existing opening ID are preserved. Existing openings may be cancelled but cannot be removed; only newly drafted openings can be removed. Switching seasons retains local drafts. Use Changes stages the proposal in Edit Festival; Submit sends listing changes and the entire selected season aggregate together to `/api/festival-edits` for one moderation decision. Basic required inputs are checked locally; schedule validation and moderation remain owned by the backend.

The submission service persists the exact encoded request body and UUID idempotency key before posting, scoped by user and festival. After an uncertain server/transport/auth result, the editor offers Retry Original and freezes draft editing. Reopening the editor or restarting the app retains that receipt. Success removes it. Definitive validation/version rejection removes the receipt, preserves local edits and shows the backend error. A conflict requires discarding the staged schedule proposal and reloading/reassessing current data; the app never silently replaces the expected version.

## Verification

Run `./ios/scripts/test-festival-schedules.sh`, `./ios/scripts/test-schedule-submissions.sh`, and `./ios/scripts/test-account-contracts.sh` from the repository root. The tests compile production models/services against isolated URLProtocol fixtures, with no real account writes. Submission tests also validate an iOS-generated aggregate with the backend's actual normalizer. The TRF fixture is copied from `web/test/e2e/fixtures/trf-2026-schedule.json` and does not assert current organizer information.
