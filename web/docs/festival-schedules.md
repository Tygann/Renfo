# Public festival schedules

Festival details load a public **Seasons & opening days** panel from the versioned
Renfo API. Visitors can select an existing season without signing in, including
historical, postponed and cancelled seasons. The initial selection matches the
overview's date range when possible, then uses the legacy season pointer or the
API's first season. This is a display selection, not a new backend date rule.

The panel shows local dates/hours, themes, admission details, age restrictions,
ticket links and explicit cancellation labels. It distinguishes missing opening
data from a partial or complete schedule. Imported seasons retain their
verification notice. No opening days, timezones or closing hours are inferred.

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
