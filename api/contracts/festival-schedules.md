# Festival schedules and moderation

Production origin: `https://www.renfo.app`. All routes below are under `/api/v1`.
Monitoring state and pilot setup are described in [festival-monitoring.md](festival-monitoring.md).
These routes require the Worker changes accompanying migrations 017–020 to be
deployed. Applying SQL alone does not publish Worker routes.

## Storage

| Table | Purpose | Important columns |
| --- | --- | --- |
| `festivals` | Stable identity, location, official links | Existing fields; `schedule_version` (aggregate optimistic version), `legacy_season_id` (transition pointer) |
| `festival_seasons` | One named run/season; multiple runs per year allowed | UUID `id`, `festival_id`, `label`, optional `year`, `start_date`, `end_date`, `date_status`, `event_status`, `schedule_completeness`, `timezone`, `ticket_url`, `origin`, `needs_review`, timestamps |
| `festival_dates` | Individual continuous openings; preserved legacy ranges | Existing bigint `id`, `festival_id`, `season_id`, `record_kind`, `start_date`, `end_date`, `opening_time`, `closing_time`, `last_entry_time`, `event_type`, `theme`, `theme_description`, `event_status`, `admission_type`, `minimum_age`, `ticket_url`, timestamps |
| `festival_schedule_submissions` | Immutable proposal, evidence, review decision | UUID `id`, `festival_id`, `season_id`, `submitted_by`, `idempotency_key`, `expected_version`, `proposal`, `status`, review fields |
| `festival_schedule_revisions` | Approved before/after schedule snapshots | `festival_id`, `season_id`, `submission_id`, `changed_by`, `previous_values`, `applied_values`, `created_at` |

The existing 70 `festival_dates` records are tagged `legacy_season_range` and
linked to seasons. They are historical evidence, **not opening-day records**.
The public dates endpoint returns only `record_kind=opening`. No opening days,
next-year dates, historical hours, or timezones were inferred during backfill.
Exact matching ranges in both old tables become one season. Imported seasons
have `origin=legacy`, `needs_review=true`, and unknown schedule completeness.
This flag means provenance/timezone have not been reviewed, not that every
imported date is incorrect. New reviewed schedules require an IANA timezone.

## Routes

| Method/path | Access | Result |
| --- | --- | --- |
| `GET /festivals/:festivalId/seasons` | Public | `{festivalId, scheduleVersion, legacySeasonId, items, nextOffset}` |
| `GET /seasons/:seasonId` | Public | Season row |
| `GET /seasons/:seasonId/dates` | Public | `{items, nextOffset}`; only actual opening records |
| `POST /schedule-submissions` | Signed-in user | Submission row, HTTP 200 (also for idempotent retry) |
| `GET /schedule-submissions` | Signed-in user | Own submissions, `{items,nextOffset}` |
| `GET /admin/schedule-submissions` | Editor/admin | Review queue, `{items,nextOffset}` |
| `POST /admin/schedule-submissions/:id/approve` | Editor/admin | Approved submission row |
| `POST /admin/schedule-submissions/:id/reject` | Editor/admin | Rejected submission row |

The current Edit Festival flow submits one `POST /api/festival-edits` request.
Its `proposedChanges` contains listing fields and its optional `scheduleProposal`
contains the same full season aggregate accepted by `POST /schedule-submissions`.
An edit may be schedule-only with `proposedChanges: {}`. Reviewers approve or
reject the festival edit once; approval applies both parts in one database
transaction. Existing standalone schedule submissions stay reviewable, and
approved internal schedule records created by a unified edit are omitted from
the public submission lists so they do not appear as duplicate reviews.

Lists accept `limit=1..100` (default 100), `offset>=0` (default 0). Follow
`nextOffset` until null; retain stable IDs. Submission lists also accept
`status=pending|approved|rejected`. Responses containing database rows use
**snake_case**; the proposal request below uses **camelCase**. New routes use
`Cache-Control: no-store`; an unavailable database returns 503, never a stale
snapshot. Unpublished festival schedules are not public.

Protected requests use `Authorization: Bearer <Supabase user access token>`.
The Worker verifies the user and uses its existing backend-only Supabase admin
credential for transactional RPCs. Neither people nor bots receive that admin
credential. A bot should have an ordinary `user` profile, not editor/admin.
No special bot role is necessary to keep it from approving its own submissions.

## Proposal request

Required header: `Idempotency-Key: <UUID>`. Persist and reuse the same key and
identical request body when retrying an uncertain response. A reused key with
a different body fails with 409. Repeated approvals are also idempotent.

```json
{
  "festivalId": 1,
  "seasonId": null,
  "expectedVersion": 0,
  "season": {
    "label": "2027 Autumn Season",
    "year": 2027,
    "startDate": "2027-10-02",
    "endDate": "2027-10-10",
    "dateStatus": "confirmed",
    "eventStatus": "scheduled",
    "scheduleCompleteness": "partial",
    "timezone": "America/Chicago",
    "ticketUrl": null
  },
  "dates": [{
    "id": null,
    "startDate": "2027-10-02",
    "endDate": "2027-10-02",
    "openingTime": "10:00",
    "closingTime": "18:00",
    "lastEntryTime": null,
    "eventType": "general_admission",
    "theme": "Opening weekend",
    "themeDescription": null,
    "status": "scheduled",
    "minimumAge": null,
    "admissionType": "unknown",
    "ticketUrl": null
  }],
  "evidence": [{
    "url": "https://example.org/official-announcement",
    "sourceType": "festival_website",
    "excerpt": "Illustrative only: quote the actual announcement here.",
    "publishedAt": null
  }],
  "submissionNotes": null
}
```

These dates are examples, not an announcement to submit. Always obtain the
current `scheduleVersion` from the seasons endpoint; do not assume zero.
For a correction supply the existing season UUID; for a new run use null.
The request is the **complete desired season and its opening records**, not
a patch. Fetch every page of existing opening records before editing. Include
their IDs; missing existing IDs are rejected. Retain a cancelled opening with
`status=cancelled` instead of deleting it. Legacy summary rows must not be sent
as opening dates. No endpoint deletes seasons or historical dates.

Allowed values/rules:

- Dates: real `YYYY-MM-DD`; start must not follow end. `dateStatus=tbd` requires
  both null; `partial` requires exactly one bound; `confirmed` requires both.
- Local times: `HH:mm` or `HH:mm:ss`, nullable independently. Overnight entries
  have different start/end dates. A normal Saturday/Sunday weekend is two
  entries if the grounds close overnight; repeat the theme on both entries.
- `eventStatus` and opening `status`: `scheduled`, `postponed`, `cancelled`.
- `scheduleCompleteness`: `unknown` requires no openings; `partial` records
  only the known openings; `complete` requires confirmed bounds and scheduled
  general-admission openings covering the first and last dates. The reviewer
  must verify that all intervening openings are present.
- `eventType`: `general_admission`, `after_hours`, `school_day`, `camping`,
  `special_event`. General-admission dates must lie inside the season bounds.
- `admissionType`: `free`, `included`, `separate_ticket`, `unknown`.
- `minimumAge`: null or integer 0–120. Year: null or integer 1500–2500.
- Last entry time is supported for same-day openings only and must lie between
  known opening and closing times.
- Maximum 400 openings, 20 evidence entries, 256 KiB request body. At least one
  evidence URL and excerpt are required. URLs must use HTTP(S).
- `sourceType`: `festival_website`, `official_social`, `organizer`, `ticketing`,
  `other`. Optional `publishedAt` is an ISO timestamp with an explicit offset.
- Unknown fields are rejected. Identity, location, social links, asset keys,
  ownership, and review fields cannot be changed through a schedule proposal.

Approval/rejection body: `{"reviewNotes":"Optional explanation"}` (or `{}`).
Approval locks the festival, checks its version, applies the season/openings,
writes an audit snapshot, and records the decision in one transaction. A
failure rolls all those changes back. Exact duplicate season ranges and
duplicate opening signatures are rejected. Distinct named/year-labelled TBD
runs can coexist; identical case-insensitive names and years with both dates
unknown cannot. Same-year but different ranges are
allowed for spring/autumn runs; reviewers must distinguish these from mistakes.

409 `stale_schedule_version` means refetch and reassess; never blindly replace
the version and retry. 409 `existing_dates_must_be_retained` means an existing
opening is omitted. 400 means fix the request; 401 means refresh/sign in; 403
means insufficient role; 404 means the target is absent or not public. For
503/network errors retry with bounded backoff and the original idempotency key.

## Compatibility and rollout

`GET /api/festivals` keeps its existing public JSON fields. Its database view
selects an ongoing season, then nearest future, then most recent past. Only
reviewed seasons and the legacy current-season pointer participate; imported
historical rows cannot unexpectedly replace the current listing. Reviewed
seasons use their own timezone. Unreviewed legacy rows have no timezone; their
transition ordering uses UTC until reviewed, without storing it as the venue's
timezone. TBD/partial records follow dated candidates.

The legacy feed emits uniform opening/closing hours only when all scheduled
general-admission openings have the same known hours. Season-specific ticket
URLs override the festival's general ticket link. Cancelled/postponed seasons
are excluded from the selected upcoming dates. The rich endpoints retain them.
The Worker ETag includes projected dates/hours so midnight rollover is visible;
the existing feed cache TTL still bounds propagation (configured 900 seconds).
The legacy feed may return explicitly marked stale snapshots during outages;
monitoring agents must use the uncached versioned endpoints before submitting.

Old flat date edits continue to be captured for festivals without a reviewed
season. After the first schedule approval, flat date/time writes fail with
`schedule_api_required`: the old request cannot identify the intended season.
Metadata edits still work. Web/iOS will need a schedule editor to submit rich
date changes; this backend change does not silently replace their UI.

Badge history and the one-badge-per-festival-per-year rule remain intact.
Complete schedules validate exact general-admission days. Incomplete/unknown
schedules retain the legacy overall-range fallback; it does not imply the
festival actually opens every day. Reviewed timezone takes precedence over
the device offset for date eligibility. Existing geofence/skew checks remain.

No bot is scheduled or account created by these migrations. Monitoring cadence,
last-checked state for unsuccessful/no-change checks, and bot authentication
setup are separate from publishing schedule changes. Submission idempotency,
evidence, and revision records already preserve proposed/approved findings.

## Rehearsal and recovery

`node api/scripts/rehearse-schedule-migration.js <snapshot.json>` runs only in
an isolated PGlite database. The snapshot contains public festival/date rows,
column types, and the previous feed definition. It compares every legacy feed
field and historical date before/after. PostgreSQL tests also cover permissions,
idempotency, reviewer roles, and version conflicts.

Migration 017 creates protected `renfo_recovery.schedule_017_festivals` and
`renfo_recovery.schedule_017_dates` snapshots in its transaction. They contain
the original records and are inaccessible to public client roles. Do not expose
the recovery schema through PostgREST. Preserve the separate local snapshot
for the old feed definition and recovery if the whole project is unavailable.

Prefer roll-forward repair. Before any approvals, reverting the view using the
saved definition (drop/recreate is needed to remove appended columns) can restore
the flat read source while leaving added tables intact. After approvals, export
new seasons/submissions/revisions first and reconcile changes before reverting;
do not blindly restore the old snapshot over newer production data. Do not
restore the anonymous write policy during rollback. Defer removal of old columns
and legacy summary rows until all clients use explicit season IDs.

## Optional event icons

Opening rows expose nullable `icon`; proposals accept the same camel-case key `icon`.
Allowed names: `calendar-days`, `beer`, `anchor`, `shield`, `crown`, `sparkles`,
`tree-pine`, `music`, `tent`, `swords`, `ghost`, `flag`. Null uses the calendar
fallback. Omission preserves an existing value during approval for older clients;
explicit null clears it. Icons follow normal moderation, version checks, and audit
history. No SVG markup or image URLs are accepted. Both web and older iOS clients
remain API-compatible; the web editor exposes the picker.
