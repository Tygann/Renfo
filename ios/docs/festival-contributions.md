# Festival contributions on iOS

Use **Festivals → More → Add New Festival** (or the list footer) to propose a listing. Sign-in is required. The native form follows the original web app's groups: festival name, contact, details, address, location, resources, social, description, images, and reviewer notes. Required fields are name, street, city, state, and ZIP. Other details are optional. Coordinate inputs must be supplied together. The API remains responsible for validation and moderation.

New listings use `POST /api/festival-creates` with `proposedFestival` and `submissionNotes`. Optional native date/time controls send festival-local `dateBegin`, `dateEnd`, `timeBegin`, and `timeEnd` strings, matching the web create contract. Creation currently has no aggregate season/opening-day contract; once approved, detailed seasons can be proposed through Edit Festival. Existing edits continue to use unified schedule proposals.

Both Add New Festival and Edit Festival provide native Photos and Files selection for logo, festival map, and campground map. Files preserve PNG/JPEG/WebP content. Unsupported Photos formats such as HEIC are converted to JPEG; supported PNG/JPEG originals are preserved. The API limits logos to 5 MB and maps to 25 MB. PDF maps are not supported by this API. Image-only edits set `hasAssetUploads: true` with empty `proposedChanges`.

## Submission and upload recovery

Creation/editing occurs first, then each image is attached sequentially to `POST /api/festival-{creates|edits}/{submissionID}/assets` as multipart `assetType` and `file`. This stages private assets for moderation, rather than changing the public festival immediately. Saved proposals and assets are already displayed by My Submissions and the reviewer queue.

Before the first request, FestivalContributionService atomically saves a binary journal under Application Support/FestivalContributions, excluded from backup and protected until the first device unlock. Journals are scoped to account UUID, submission kind, and (for edits) festival ID. They contain the exact proposal body, edit idempotency key, confirmed submission ID, and remaining selected files, never credentials. Each acknowledged file is removed from the journal. Success removes the journal entirely. Reopening the corresponding form offers retry; leaving a form preserves an existing journal, but unsent drafts are discarded.

Edits retry their original body and UUID `Idempotency-Key`. The legacy edit retry receipt is still respected for requests already saved by earlier builds. Definitive API rejections allow correcting the draft. Transport/server failures and malformed successes preserve the original receipt.

The create API does **not** support idempotency keys. After an uncertain create response, iOS blocks another creation request. Find My Submission loads the account's own submissions and offers matching pending proposals with the same name/notes and a recent creation time. The user confirms which proposal to continue; its ownership/status is refreshed before remaining files attach. No proposal is selected automatically. View My Submissions also allows inspecting already-reviewed proposals. Starting over requires explicit confirmation because a lost response may still have created a proposal. Discard Local Retry removes only device-local retry data; it does not withdraw any submitted proposal.

Every request obtains a valid token for the original account. Account changes dismiss signed-in editors and stop subsequent uploads. Concurrent submissions for the same account/target are blocked. Files that fail upload stay available for retry against the original confirmed submission ID; iOS does not submit another listing/edit to retry files. If moderation has already closed the proposal, the API rejects additional uploads and the user can discard the local retry.

## Verification

`./ios/scripts/test-festival-contributions.sh` intercepts all network requests. It covers creation/multipart contracts, safe filenames, scoped credentials, durable receipts, partial upload recovery, uncertain creation and user-confirmed recovery, asset-only idempotent edits, API validation correction, corrupt receipts, malformed acknowledgements, upload limits, concurrent calls, and account changes. It also checks the native payload with the actual API normalizer. No test writes live proposals or assets.
