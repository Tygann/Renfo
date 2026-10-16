# Next Festival widget

The widget supports small and medium Home Screen sizes. Touch and hold an added
Renfo widget, choose **Edit Widget**, then search for and select a festival. New
widgets also request the system configuration prompt when added.
Each widget can track a different festival. No account or location permission is
required. Existing placeholder widgets use the same widget kind and will prompt
for festival selection.

The widget reads the public festival catalog and versioned seasons/opening dates
API. The app and extension compile the same schedule models, date formatting,
and API configuration sources. The medium size adds location, published hours, and theme information. Both sizes
show the festival logo, name, next date, and calendar-day countdown. Tapping a configured widget uses `renfo://f/<id>` to open
the festival in the existing app navigation.

Only confirmed seasons and scheduled general-admission opening records produce
countdowns. Restricted school days, camping, and separate special events are not
treated as ordinary festival openings.
Cancelled and postponed records are excluded. Partial schedules identify the next
*published* opening. Season date ranges are not treated as daily opening schedules.
Dates and transitions use the festival timezone. Missing hours never imply that a
festival is currently open; multi-day ranges say "Scheduled today" rather than
claiming continuous opening. Past seasons do not recur automatically.

WidgetKit receives a day of timeline entries, with hourly updates and exact
opening, closing, and next-midnight transitions. A network refresh is requested
three hours later; iOS controls when refreshes actually run. The extension stores
its own last good public API responses. Failed requests can use schedules fetched
within the last 24 hours, visibly labeled as saved and potentially changed. Older
schedules produce an unavailable state. The configuration catalog can fall back
to a saved copy for seven days. No credentials or App Group entitlements are added.

The unused example timer control and template Live Activity have been removed.

## Verification

From the repository root:

```sh
./ios/scripts/test-next-festival-widget.sh
# Optional read-only production API smoke check:
./ios/scripts/test-next-festival-widget.sh --live
xcodebuild -project ios/Renfo.xcodeproj -scheme Renfo \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath /tmp/renfo-widget-build build
./ios/scripts/check-widget-bundle.sh \
  /tmp/renfo-widget-build/Build/Products/Debug-iphonesimulator/Renfo.app
```

Before submitting, verify on an iPhone:

1. Add each widget size and select Texas Renaissance Festival (or another festival
   with published upcoming opening dates). Confirm the selected festival persists.
2. Compare the countdown, next opening, location, and medium-size hours with the
   festival detail schedule. Inspect light, dark, and tinted Home Screen appearances.
3. Tap each widget with Renfo closed and already open. Confirm its festival detail
   appears in both map-sheet and tab navigation modes.
4. Check a festival without dates, then edit the widget to a different festival.
5. Confirm the widget gallery and Control Center no longer offer the example timer.

## Suggested App Review notes

Use after verifying the uploaded build:

```text
We replaced the unfinished widget with a configurable Next Festival widget and
removed the example timer control and template Live Activity.

To test: add Renfo's Next Festival widget to the Home Screen, touch and hold it,
choose Edit Widget, and select Texas Renaissance Festival. No sign-in is needed.
The widget displays the next published opening date, countdown, and festival
location. The medium size also shows published hours and theme information.
Tapping the widget opens the selected festival in Renfo. Choose another festival
in Edit Widget to personalize it. Widgets refresh their schedule through the
public API and distinguish saved offline data from a fresh schedule.
```

Choose a festival with upcoming published dates at the actual review date; do not
rely on a past season remaining an appropriate review example.

## Widget missing from the gallery during development

The app's Embed Foundation Extensions phase must run for ordinary builds as well
as archives (`buildActionMask = 2147483647`,
`runOnlyForDeploymentPostprocessing = 0`). An archive-only copy phase builds the
extension but leaves it out of the app installed by Xcode Run, so Renfo cannot
appear in the widget gallery. A successful compile alone does not verify embedding;
run the bundle check above against the app you plan to install.

After rebuilding, run the app on the iPhone again and open Renfo once, then return
to the Home Screen widget gallery. This replaces the existing app without deleting
its data. If the verified extension is still absent from the gallery, inspect
on-device WidgetKit/extension registration logs before trying a reinstall.

## Artwork and layout

The system festival picker supplies a leading image through the App Entity's
`DisplayRepresentation`. Logo URLs follow the same shared `FestivalLogoSource`
resolver as the app: explicit logo keys/URLs first, then legacy state/abbreviation
keys. The picker receives local PNG thumbnail data, not remote image URLs.
Artwork never determines whether a festival is selectable.

The picker reads a saved catalog immediately when it is less than seven days old;
only a cold or expired catalog needs a network request. Picker queries read cached
thumbnails only, so slow or missing artwork cannot delay returning festival rows.
Normal widget timeline updates refresh the catalog and warm thumbnails with at
most four concurrent requests and a short best-effort budget. Uncached artwork
uses a crown symbol until a subsequent picker query finds a warmed thumbnail.
The selected widget fetches its logo before creating the timeline, rather than
loading network images in its SwiftUI body.
Logos are downsampled to at most 128 pixels on their longest edge, preserving aspect
ratio. Valid thumbnails are reused for seven days, with up to 30 days of offline
fallback and at most 256 cached files. Missing or invalid artwork leaves the
schedule usable. Artwork caching is separate from the shorter schedule cache.

Both sizes use a left-aligned hierarchy: festival identity, a prominent temporal
label ("Tomorrow", "In 5 days", or the current schedule status), then the opening
date. Both sizes put festival identity first and the transparent logo on the
trailing edge, with no redundant "Next opening" header. The small name allows up
to three lines. Medium widgets use a larger logo and temporal label, add location,
and balance the opening summary against the theme in a second column. Hours
remain on a full-width footer line to keep the timezone readable.
The countdown stays with its date instead of floating in a separate corner.

Logos preserve their source transparency, with no backing tile, fill, border, or
forced crop. Tinted or clear appearances use desaturated logo rendering.
The system owns the widget background, margins, and corner
treatment. The primary temporal label participates in the system accent group. VoiceOver
reads the festival name and countdown while ignoring decorative duplicate logos.
The widget kind, festival IDs, selection, and tap-through route remain compatible
with existing widgets.

On-device visual checks should include both sizes, a long festival name, a missing
logo, an offline schedule, and light/dark/tinted Home Screen appearances. Check that
picker thumbnail loading remains bounded, and that logos do not
crop or obscure the next opening information.
