# Festival check-ins and earned badges

The map keeps its combined map-style/location control unchanged. A separate
44-point glass check-in button sits below that control. It opens a native form,
preselecting the map's selected festival when available. A festival picker also
allows checking in without changing the map selection. Users must sign in.

Check-in requests obtain a fresh Core Location sample, including horizontal
accuracy, then POST to `/api/festival-check-ins` with the selected festival ID,
current ISO timestamp and JavaScript-compatible timezone offset (west of UTC is
positive). The backend owns opening-date, venue timezone, distance, clock skew
and duplicate validation. The client displays its error message and allows an
explicit retry. It does not infer eligibility from the old flat festival range
or prevent a retry based on the device's year. Closing the form cancels its
location/request task; authorization denial and location timeout have recovery
messages. Location acquisition uses a separate one-shot manager and does not
change the map's existing location behavior.

Settings → Account shows earned badges inline and reads `/api/festival-badges` and shows only earned
badges. The collection is account-scoped and clears on account changes. Delayed
reads/check-in responses cannot populate a replacement account's collection.
A check-in response updates this year's badge immediately while preserving older
years, then reloads the authoritative history. Success and already-earned results
link to the badge detail. Each attendance year appears once; selecting a year
shows its saved festival-local date or an explicitly marked UTC fallback.

Badge artwork comes from `festival.badgeKey` returned by the API. The client does
not copy the backend's festival/artwork assignments. Images use the existing
Cloudflare asset origin and resize route (276 pixels in the gallery, 780 in the
detail). Missing/loading/failed artwork uses the original `FestivalBadge` view
unchanged, including its festival logo. Mock attendance years and repeated year
chips have been removed.

Run `./ios/scripts/test-festival-badges.sh` from the repository root. The harness
compiles the actual badge models, service and store against URLProtocol fixtures;
it never records real attendance. Tests cover authenticated reads, request fields,
timezone sign, historical-year merging, duplicates, API rejections, artwork URL
fallback, sign-out races and malformed responses. Runtime verification may read
an existing account's earned badges, but must not fabricate location/date data or
create attendance records merely to demonstrate success.

Earned badges share the existing gallery content in a native Account Form section, above the account actions, and are hidden while editing. Tapping a badge opens the existing badge detail. There is no separate earned-badges Settings row. Simulator verification confirmed all three earned artwork images and Account-to-badge-detail navigation.
