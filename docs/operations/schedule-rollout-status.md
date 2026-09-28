# Schedule restructure rollout status

## Implemented

- API migrations 017–021 retain numeric festival/date IDs, add UUID seasons and
  moderated proposals, preserve historical ranges, and record private monitor
  history. No further schema migration was needed for this client/helper pass.
- Web reads the schedule API, supports proposals/review, and exposes seasons and
  individual openings. Browser tests cover approval, rejection, stale/unavailable
  comparisons, uncertain submission retries, and public schedule rendering.
- iOS source now has typed season/opening models, a paginated repository, and
  read-only season/opening screens linked from festival details. Dates stay local
  calendar strings so device timezone changes cannot move an opening day. The
  public API fallback now matches the configured `https://www.renfo.app` origin.
- Local monitoring helper uses a dedicated regular-user account, DPAPI storage,
  request journaling, run locks and fixed routes. The
  email-link sign-in and authenticated manual pilot succeeded on 2026-09-28 UTC.
  Both pilot proposals were approved on 2026-09-28 UTC. On-demand chat runs are
  the preferred next step; the old automation remains paused.

## Compatibility dependencies retained deliberately

| Dependency | Why retained | Retirement condition |
| --- | --- | --- |
| `/api/festivals` flat dates/hours | Existing web summaries, iOS repository/cache and installed older clients consume this projection. | Release and observe compatible clients; deleting it now would break installed apps. |
| `festivals` legacy fields / `legacy_season_id` | Compatibility projection and imported season selection. | Separate reviewed migration after client adoption and feed contract transition. |
| `festival_dates.record_kind=legacy_season_range` | Historical evidence, distinct from real openings. | Preserve; not obsolete disposable data. |
| iOS optional `festival_dates` model property | Old cache decoding compatibility; current API adapter leaves it nil. | Remove with an intentional cache/version cleanup; the dead detail rendering was removed now. |
| Legacy metadata submissions | Still support identity/location/social edits. | Continue using them for metadata; schedule changes use versioned schedule submissions. |

No database table/column removal is warranted merely to finish the migration.
The backend blocks legacy schedule writes once a reviewed season exists.

## Remaining external gates

1. Build and exercise the new iOS screens on a Mac/Xcode: loading, failed request
   retry, back navigation, historical/TBD/cancelled seasons, varying daily hours,
   themes, and timezone behavior. Windows source/project inspection is not an
   iOS compile or simulator test. No App Store release has been made.
2. Use on-demand runs to work through the live-catalog backlog in batches of ten.
   The five-festival pilot and its follow-up verified proposal submission,
   approvals and unchanged checks. Confirm new batches keep duplicate and
   history checks intact before considering automatic scheduling.
3. Human decisions on the [data review queue](schedule-data-review-2026-09-26.md).
   Unavailable or conflicting evidence is preserved for review, not auto-corrected.
4. If automatic scheduling is wanted later, choose one computer and activate
   only after an explicit go-ahead. No paid model API fallback is configured.

## Manual pilot and work-PC handoff — 2026-09-28 UTC

- Verified dedicated `support@renfo.app` bot UUID and regular-user role using
  the existing helper. Five allowlisted festivals considered, two researched,
  three deferred for the small pilot. No published changes.
- Clayshire Castle (77): proposal `8842ce6a-4c3a-439d-87a9-6afd90f9cc64`
  retains September 26–27, 2026 bounds and adds two documented openings
  (Saturday 10–18, Sunday 10–17) and verified timezone. Evidence:
  https://www.clayshirecastle.com/medieval-faire.html.
- Tennessee Medieval Faire (70): proposal `011ccf59-1149-4390-a5dc-a2543bccb70f`
  corrects the existing 2024 season's imported end year from 2025 to 2024 and
  adds six documented October opening days. Evidence:
  https://darkhorsellc.ticketspice.com/tennessee-medieval-faire-2024.
  Current/future operation remains unverified: official site unavailable,
  Facebook throttled, third-party leads not accepted as authoritative.
- Both proposals were pending and unreviewed at verification. Monitoring checks
  `954f11fc-3bb9-49c3-8b21-e0b2eccc8e51` (77) and
  `af67f083-81a2-4b6d-970b-efee0df72603` (70) were read back successfully.
  Next-check times: October 5 and October 1 respectively, around 02:20 UTC.
- Replaying all four completed local requests reused their original keys and
  record IDs without another HTTP POST. Remote lists still contained exactly
  two proposals and two checks. This verifies local replay prevention, not a
  new live server retry test. Published versions and openings were unchanged.
- Run ended cleanly; no pending journal requests or active run remained.
  Authentication helper validation: 62 backend tests and lint passed.
- Existing local automation ID: `renfo-festival-date-monitor`, paused; intended
  cadence Monday/Thursday 10 AM America/Chicago. Do not activate or create a
  second runner until the owner reviews the pilot and explicitly authorizes it.
- On another Windows PC, pull the repository and follow
  [email-link setup](local-festival-monitor.md) if bot API access is needed.
  DPAPI credentials and local automation configuration are not carried by Git.
  Do not copy credentials; provision a separate local session interactively.
  Read the bot's remote proposals and monitoring history before further research.
  Only one machine may run monitoring at a time. Human review uses the owner's
  reviewer account in Renfo Settings → Review; the bot must never approve.
- The full local report and completed journals remain outside Git under
  `%LOCALAPPDATA%\Renfo\monitor`; this note preserves the non-secret handoff.
  Individual-day hours presentation remains deferred; no UI changes were made.

## Approval follow-up — 2026-09-28 UTC

- Both pilot proposals were approved through the owner's reviewer account.
  Festival 70 and 77 each advanced to schedule version 1. The live API contains
  six 2024 Tennessee openings and two 2026 Clayshire openings, respectively.
- The public feed reflects Tennessee's corrected October 20, 2024 end date and
  Clayshire's shared 10:00 opening time. Clayshire has different daily closing
  times, so the flat summary has no single closing time.
- The web detail panel had excluded past seasons from its expandable opening-day
  view. The client now offers the most recent reviewed past season when no
  current or future season exists, clearly labeled as past. Individual-day
  hours presentation in the collapsed overview remains deferred.
- This PC has a separate verified DPAPI bot session and no automation. Use the
  manual skill invocation in [the local runbook](local-festival-monitor.md);
  keep the original PC's scheduler paused to avoid overlapping runners.

## Catalog queue follow-up — 2026-09-28 UTC

- The five-festival pilot was expanded to a full-catalog on-demand queue. The
  live feed contained 86 festivals at implementation time. Each run selects at
  most ten, prioritizing never-checked festivals and then overdue checks, with
  active and near-future festivals first within the initial backlog.
- The helper saves the selected batch per run and only stages writes for those
  IDs. Pending journal requests keep their original retry keys. Human approval,
  evidence requirements and the single-computer rule remain in force.
- The two follow-up proposals for Sherwood Forest Faire and Scarborough
  Renaissance Festival were approved on 2026-09-28 UTC. The scheduler remains
  inactive; repeated manual runs are needed to clear the initial backlog.
