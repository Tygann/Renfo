# Renfo Release History

This document records user-facing notes for Renfo iOS builds prepared for or
uploaded to TestFlight or App Store Connect. It is not a full development changelog.

Keep entries newest first. The latest confirmed uploaded-build entry for the
target channel is the comparison boundary for future notes. App Store notes
cover changes since the previous App Store build, including changes already
described in intervening TestFlight notes. Draft entries do not advance that boundary.
An upload, review submission, and public release are distinct events; record only
what the user confirms. This workflow runs when requested, without automatic
App Store Connect monitoring or publishing.

## Workflow

1. Identify the target version, build, and channel. Check Xcode settings as a
   local reference, but use the actual uploaded build's metadata when supplied.
2. Read the latest confirmed uploaded-build entry for the target channel and compare its source commit
   with the target build's source. If the baseline or target source is missing,
   ask for it or clearly describe the uncertain range before finalizing notes.
   Do not treat all repository history as new or assume current HEAD was uploaded.
3. Review meaningful iOS product, reliability, performance, and polish changes.
   Include API changes only when available to and relevant to this build; exclude
   web-only work, unreleased changes, and implementation details.
4. Return finalized user-facing copy in a fenced `text` code block for direct
   pasting. Save it below as a draft with its source boundary and any uncertainty.
5. When the user confirms the upload, update that entry with the actual version,
   build, channel, upload date, and source commit. Record submission or release
   dates separately when confirmed. Update an existing entry for the same build
   rather than duplicating it merely because its status changed.
6. Keep the documentation change focused and suggest a commit message. Git tags
   are optional; a recorded source commit is the preferred comparison anchor.

Example request: “Prepare App Store notes for Renfo version X.Y, build N, from
commit SHA.” After uploading: “I uploaded that build; log it.”

## Note style

- Lead with new features or the highest-value user-visible change, followed by
  polish, performance, reliability, and fixes.
- Default to one short introductory sentence and 3–5 concise bullets. Combine
  related work and name concrete improvements instead of generic filler.
- Public App Store notes focus on what changed and improved, without tester
  instructions.
- TestFlight notes may add 2–4 focused “Please test” prompts for important or
  risky flows. Aim for roughly 60–120 words of pasteable copy.
- Keep internal source details and uncertainty outside the pasteable copy.

## Entry template

Copy this template into the entries section. Remove inapplicable fields and
replace placeholders with confirmed values; use `Unknown` for unavailable facts.

```markdown
## Version X.Y (Build N)

- Status: Draft / Uploaded / Submitted for review / Released
- Channel: TestFlight / App Store
- Upload Date: YYYY-MM-DD (only when confirmed)
- Submission Date: YYYY-MM-DD (only when confirmed)
- Release Date: YYYY-MM-DD (only when confirmed)
- Source Commit: full commit SHA for this build, or Unknown
- Compared From: previous uploaded build and source commit, or Unknown

### User-Facing Release Notes

This update adds [main change] and improves [main improvement area].

- ...
- ...

Please test:

- [TestFlight only: focused flows]

### Internal Summary

Major source changes covered, comparison range, and any known uncertainty.
```

## Entries

## Version 2.4 (Build 171)

- Status: Uploaded / available in internal TestFlight (Apple Ready to Test, verified)
- Channel: TestFlight
- Date: 2026-12-29 (Apple processing completed at 21:59:07 UTC; upload time unknown)
- Source Commit: `2e5eedaeca6887c80b60c0c2ea4c857ffe56992e` (Xcode Cloud source verified)
- Compared From: Build 170; expected preview source `3d595ee9ba0358083c9521b318b616c49516f760`

### User-Facing Release Notes

Private guilds can now plan faire-linked events.

• Create an event with a faire, start and end dates, local timezone and meeting spot. Open it from Guild Events or the guild feed and verify the details match.
• If authorized, edit or cancel an event. RSVP Going, Maybe or Not Going, or clear your response. Check the counts update and cancelled events stop accepting new RSVPs.
• Retry an interrupted update without creating duplicates. Verify event details and RSVP counts are member-only and disappear after sign-out or loss of membership.

### Internal Summary

The Events-only batch was archived by Xcode Cloud's Fast Preview internal-only
workflow from the exact source above; the archive succeeded, Apple processing
completed, and App Store Connect confirmed Ready to Test in the existing internal
tester group. The actual 90-word What to Test notes matched the Events-only
copy above. This is the latest confirmed available internal build and the comparison
boundary for the next Guilds UI polish notes. No external TestFlight or App Store release occurred.

## Version 2.4 (Build 170)

- Status: Uploaded / available in internal TestFlight (user confirmed)
- Channel: TestFlight
- Date: 2026-12-29 (Apple processing completed at 20:06 UTC; upload time unknown)
- Source Commit: Expected `3d595ee9ba0358083c9521b318b616c49516f760` (exact preview branch source; App Store Connect source lookup not independently available)
- Compared From: Build 169; expected preview source `c5d355beb8aa111a5fd9608645537fe51860ebe1`

### User-Facing Release Notes

Intended build delta: private Guild activity feed with posts, comments, pinned announcements and reporting. Focus testing on privacy after sign-out or loss of membership, and retrying interrupted updates without duplicate content.

### Internal Summary

The user confirmed Build 170 is available after Apple's processing notice. The preview source's
`ios/TestFlight/WhatToTest.en-US.txt` contained 329 words, including cumulative prior-build
notes; the user reported that earlier changes repeated. The exact source note file is preserved
at the expected source commit, not represented above as a verified readback of the existing
build's notes. Use the latest available build's expected source as this Events comparison
boundary, with the source association explicitly unverified until an authoritative lookup.
Keep future notes specific to the upcoming tested batch; do not repeat older available features.

## Version 2.3 (Build 104)

- Status: Draft
- Channel: App Store
- Source Commit: Unknown (build 104 source not independently verified)
- Compared From: Version 2.2 (Build 94); source commit unknown

### User-Facing Release Notes

This update adds more ways to celebrate your festival visits and help keep Renfo up to date.

- Check in at festivals and collect badges that remember your visits year after year.
- Personalize your profile with a photo and adjust its crop and position.
- Suggest new festivals, update listing details and opening schedules, and submit festival logos and maps.
- Track your suggestions and see their review status and feedback in My Submissions.
- Share festival pages directly from the app, with improvements to accessibility and festival browsing layouts.

### Internal Summary

Prepared for the user's stated target of version 2.3, build 104. Upload,
submission, and release status have not been confirmed for this entry.

Reviewed iOS history after the 2.2-to-2.3 version bump at
`97d158313047e9866e143065d90ae697be0bfd84`, through the latest product change at
`1433b77b55843c09516973a8a2af4808193b898a`, and the accounts, festival badges,
contributions, schedules, and sharing documentation. This is a provisional
review range, not a verified diff between the uploaded builds. Confirm that
build 104 contains these features before finalizing the entry. Neither build's
exact source commit is known; the version bump does not establish build 94's
source boundary.

The notes prioritize API-backed check-ins and attendance history (`f99b911`),
profile photo editing (`bf850d3` and later polish), schedule proposals
(`00a897d`), festival creation and image uploads (`65c1c4b`), submission history
(`c4c0b78`), sharing (`be8bf0a`), accessible forms (`bad7cd1`), and adaptive
browsing (`1433b77`). Initial badge views existed before the version bump;
the notes describe functioning check-ins and collections rather than claiming
that all badge UI is new. Sharing copy does not promise verified website-to-app
Universal Link handoff. Admin/reviewer-only tools, web-only work, and the
previously announced API migration are omitted from the public copy.

## Version 2.2 (Build 94)

- Status: Uploaded
- Channel: App Store
- Upload Date: Unknown
- Source Commit: Unknown
- Compared From: Unknown

### User-Facing Release Notes

Renfo now runs on a new API-powered backend, improving performance and reliability.

### Internal Summary

The user confirmed this was the last build uploaded to App Store Connect for
App Store distribution, rather than TestFlight. Submission and public release
dates/status have not been confirmed.

The supplied notes are a reference, not an exhaustive inventory of this build
or earlier builds. Do not assume a feature is new merely because it is absent
from these notes. The API-powered backend transition is already covered here
and should not be announced again as new without a distinct subsequent change.

Git history includes version bumps from 2.2 to 2.3, but no verified build-94
source boundary was identified. Those version bumps alone do not establish the
uploaded source commit. Until that boundary is confirmed, inspect history and
flag uncertain inclusion when drafting the next App Store notes; do not present
the comparison as an exact code diff from build 94.
