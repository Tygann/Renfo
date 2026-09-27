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
  request journaling, run locks, fixed routes and pilot festival allowlist. The
  project skill and paused automation are preparation only.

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
2. Interactive sign-in for the dedicated bot, followed by one authenticated
   manual smoke test and review. Account email confirmation alone is insufficient.
3. Human decisions on the [data review queue](schedule-data-review-2026-09-26.md).
   Unavailable or conflicting evidence is preserved for review, not auto-corrected.
4. Activate the local automation only after the manual test and explicit go-ahead.
   No paid model API fallback is configured.
