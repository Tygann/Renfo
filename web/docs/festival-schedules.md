# Public festival schedules

Festival details load a public **Schedule** panel from the versioned
Renfo API. Visitors can select an existing season without signing in, including
historical, postponed and cancelled seasons. The initial selection matches the
overview's date range when possible, then uses the legacy season pointer or the
API's first season. This is a display selection, not a new backend date rule.

The panel shows local dates/hours, themes, admission details, age restrictions,
ticket links and explicit cancellation labels. It distinguishes missing opening
data from a partial or complete schedule. Imported seasons retain their
verification notice. No opening days, timezones or closing hours are inferred.

The compact header shows a season selector only when multiple seasons exist.
The overview's date range is not repeated for the currently displayed season.
Consecutive themed days with identical hours, status and admission details are
grouped into expandable rows. Each daily record remains available inside; days
with different hours or cancellation status stay separate. The section uses the
same surface, radius, text colors and separators as adjacent detail cards.

`test/e2e/fixtures/trf-2026-schedule.json` contains 17 opening days and eight themes
verified against [TRF's official themed weekends](https://www.texrenfest.com/p/the-kingdom/themed-weekends)
and [official hours](https://www.texrenfest.com/) on September 26, 2026.
It is test data only, not a production import or an approved schedule proposal.

The existing overview remains the compatibility summary. Selecting another
season only changes the schedule panel; it does not change check-in eligibility,
the festival's main ticket link, or the map/list's current date projection.

Failed requests show retry controls, not an empty schedule. Public requests have
a 15-second timeout. Generation checks discard outdated festival/season results;
closing festival details clears the panel. HTTP(S) ticket links are allowed, and
all source-provided text is rendered as text rather than HTML.

Coverage includes date/hour formatting, missing daily data, varying hours,
cancellation, escaped content, season switching, retries, navigation races,
mobile width, and integration with the actual festival detail panel.
