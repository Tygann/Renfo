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
