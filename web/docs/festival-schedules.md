# Festival schedules

## To do

- [ ] Still need to figure out the optimal way to display individual day start and
      end times without confusing or redundant information. UI changes are deferred.
      One option to evaluate: show summary hours while collapsed, then replace them
      with specific hours beneath each event when the schedule is expanded.

Festival details show the current or nearest upcoming season's published schedule.
The overview date row expands the schedule inside the same card, above hours.
It starts collapsed and supports click, Enter, and Space, matching Weather. No
disclosure appears without useful openings. Event names lead each row and compact
dates trail; long names wrap. There is no visitor year selector. When no ongoing
or future season exists, the most recent reviewed past season can expand to show
its documented openings and is labeled as past. Imported history remains in the API.

The section is hidden when no useful openings exist. Themes, separated weekends,
differing hours and special events make a schedule useful; a plain continuous
run with identical hours does not duplicate the overview. Consecutive themed
days with matching details form compact, non-collapsible rows. Dates omit the
year when the overview establishes it. Matching overview hours are not repeated;
exceptions, cancellations and special admission details remain visible. Last-admission times remain in the database but are omitted from the visitor display.

## Editing

Dates & Hours and Schedule are part of the existing Edit Festival form. The +
control opens an inline entry composer. Selecting weekdays within a date range
creates separate daily openings, without treating closed nights as continuous
opening time. Existing opening IDs are retained; cancellation preserves history.
Changing usual hours updates matching general-admission rows and preserves
exceptional daily hours. Unknown opening days are never inferred.

One Submit for Review action submits changed schedule data and metadata to their
existing API endpoints. Schedule changes require source evidence and a timezone.
Successful steps are retained if a later step fails. Schedule retries reuse the
same idempotency key; uncertain metadata responses are reconciled against the
user's own submissions before another write is attempted. Receipts are scoped to
the signed-in user and festival in session storage. Unresolved requests fail
closed rather than producing duplicates. Reopening offers schedule draft restore.

## Texas Renaissance Festival

The 2026 schedule has 17 daily openings and eight themes, verified against
[official themed weekends](https://www.texrenfest.com/p/the-kingdom/themed-weekends)
and [official hours](https://www.texrenfest.com/). The owner-authorized production
import was applied September 27, 2026 using `api/scripts/import-trf-2026.sql`.
It updates the existing 2026 season and preserves 2025 and legacy date records.
The import's audit marker is `trf-2026-official-20260927`; rerunning is a no-op.
`test/e2e/fixtures/trf-2026-schedule.json` provides the matching browser fixture.

Public requests have a 15-second timeout. Failed or stale results never leave
another festival's schedule visible. Closing/reopening retries loading. Source
text is rendered as text, and ticket links allow only HTTP(S).

Validation covers public rendering, mobile layout, missing schedules, differing
hours, cancellations, navigation races, integrated editing, weekday expansion,
ID preservation, partial submission failures and uncertain-response recovery.

The optional Icon picker saves a curated symbol through the normal review flow. Editing an icon applies it to existing days with the same theme in the season; weekday expansion copies it to every new day. Missing icons use a calendar. Icons are decorative; titles remain the accessible meaning.
