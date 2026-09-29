# Festival monitoring

Migration 021 adds private, append-only check history and a per-user/per-festival
latest-state index. It does not change published festival data or grant approval.
Use the same Supabase user bearer authentication as schedule submissions.

| Method and path | Purpose |
| --- | --- |
| GET `/api/v1/monitoring/state` | Own latest checks, ordered by next check time |
| GET `/api/v1/monitoring/checks` | Own immutable check history, newest first |
| POST `/api/v1/monitoring/checks` | Record a completed check and advance own state |

Both GET routes accept `festivalId`, `limit=1..100`, and `offset`; responses are
`{items,nextOffset}` with snake_case database rows. Follow every page. Missing
state means never checked. Fetch `/api/festivals` and season records separately
to prioritize candidates. The on-demand local runner now uses the live catalog
and saves a selected batch of at most ten due festivals per run. State by itself
is not an automatic scheduler.

Migration 023 adds `scope=schedule|details` to checks and state. Existing records
remain `schedule`; GET defaults to `schedule` for backward compatibility. Use
`scope=details` to read listing checks or run `queue-details`. Detail checks use
`editSubmissionId` instead of `submissionId`; a submitted check must reference
an edit owned by the bot for that same festival. The two scopes have independent
next-check times, so a schedule pass cannot mark listing details complete.

POST requires `Idempotency-Key: <UUID>` and accepts:

```json
{
  "festivalId": 1,
  "scope": "schedule",
  "outcome": "unchanged",
  "announcementFingerprint": "sha256-of-normalized-announcement",
  "sourceUrls": ["https://www.texrenfest.com/"],
  "submissionId": null,
  "notes": "No new confirmed season found.",
  "nextCheckAt": "2026-10-04T15:00:00Z"
}
```

For a detail submission, use `"scope":"details"`, set `submissionId:null`,
and set `editSubmissionId` to the returned festival edit UUID. For an unchanged
detail check both IDs are null. Older schedule clients may omit `scope` and
`editSubmissionId`.

Outcomes: `unchanged`, `submitted`, `needs_review`, `unavailable`, `error`.
`submitted` requires an existing submission of the matching scope belonging to
this user and festival. Fingerprint is nullable, at most 200 characters. Notes are nullable,
at most 2,000 characters. Up to 20 HTTP(S) source URLs, each at most 2,000 chars.
The server stamps `checked_at`; new checks must schedule the next check between
one hour and 180 days from server time. Identical retries return the original
row even after that next-check time has passed. Changed requests with the same
key return 409. Persist both payload and key before sending.

RLS allows users to read their own records and reviewers to inspect all records;
these API GET routes intentionally return only the authenticated user's records.
Anonymous users cannot read them. Direct client mutation and direct execution
of the recording RPC are denied. Only the backend service role executes it,
using the verified user ID, never a client-provided actor ID.

There is no distributed lease API. Run only one scheduler per bot account,
with overlapping runs disabled. Submission version checks still prevent stale
publication, but the runner must compare pending/rejected proposals and all
relevant fingerprint history before creating another proposal. State records
alone do not prevent multiple schedulers from doing duplicate web searches.

## Pilot and rollout

- Account: `support@renfo.app`, display name `Renfo Bot`, regular `user` role.
  Account confirmation and role were verified on 2026-09-26.
- Proposed pilot allowlist: 1 (Texas Renaissance Festival), 2 (Sherwood Forest
  Faire), 3 (Scarborough Renaissance Festival), 70 (Tennessee Medieval Faire),
  77 (Clayshire Castle Medieval Faire). This covers multiweekend, missing-future,
  ambiguous historical, and recently ongoing events.
- Start with one manual research run, then two scheduled runs per week; five
  searches maximum per run. Every proposed schedule requires human approval.
- Selected runner: an on-demand Codex chat using the
  [local helper and runbook](../../docs/operations/local-festival-monitor.md).
  The original PC's automation remains paused. A separately billed model API is
  not configured; never activate two runners for this bot.
- No scheduled runner is enabled by this migration. Interactive bot sign-in,
  an authenticated manual pilot and human approval succeeded on 2026-09-28 UTC.
- Use [the runner instructions](../prompts/festival-monitor.md) with the
  [schedule contract](festival-schedules.md) for implementation.

## On-demand catalog coverage

After the five-festival pilot, the local helper selects up to ten festivals per
manual run from the full live feed. Never-checked festivals come first, then due
festivals ordered by oldest next-check time. Active and near-future festivals
break ties ahead of past and discontinued entries. Future-due checks are skipped.
The selection is saved with the run and required for staging proposals or checks.
Repeat manual runs to cover the initial backlog; no automatic schedule is active.

An explicit local `begin-full` mode freezes every current live catalog ID in
both queues regardless of next-check time. `progress` reports all unfinished
unique IDs at once while retaining the same run and write lock.
Full-sweep checks require a durable per-festival field audit in the local
journal. This changes no server route, monitoring schema, reviewer permission,
or publication behavior.

Migration 026 adds reviewed edit support for the public `abbreviation` field.
Deploy the API validator after that migration before submitting abbreviation
proposals.

## Imported-data review, 2026-09-26

All 145 imported seasons still have unknown timezone and `needs_review=true`.
That flag reflects missing provenance, not proof that their dates are incorrect.
Do not blanket-approve them or infer timezone from the bot's local timezone.
Resolve timezone using verified venue location and an IANA timezone boundary
lookup, then confirm the corresponding season's dates before submitting it.

Festival 70 has an imported range `2024-10-05` through `2025-10-20`. Its official
website timed out during this review. Preserve the record and request evidence;
do not turn it into a guessed same-year range or confuse the organizer's other
events with this festival.

Ten festivals lack coordinates: 72, 77, 78, 79, 80, 81, 82, 83, 84, 85. Festival
72 also lacks an official website. Establish their venue/source identity before
using location-derived timezone or geofenced check-ins. These were not changed.

## Recovery

Disable the runner first if findings are poor or costs rise. Monitoring state can
remain; it does not affect the public feed. Rejected proposals do not mutate
seasons. Correct an approved schedule with a new versioned proposal; use revision
history for the prior values. Do not delete historical openings or undo migration
017 merely to stop monitoring.
