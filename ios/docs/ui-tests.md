# Native UI regression tests

`RenfoUITests` is an XCTest UI target in the shared Renfo scheme. Run it through
Xcode's Test action, or from the repository root with an explicit simulator:

```sh
./ios/scripts/test-ui.sh SIMULATOR_UDID
```

Use Debug and normal signing. Fixtures are compiled only for Debug simulator
builds and require the `--renfo-ui-tests` launch argument. Each test verifies the
fixture marker before touching controls. Release and physical-device builds do
not contain the fixture entry point.

## Isolation

The fixture root opens the production Settings view in a NavigationStack, using
production Account, submission, review, and badge screens and stores. It bypasses
the map shell to keep navigation tests deterministic. A separate Supabase client
uses `AuthLocalStorage` backed by locked memory, an `.invalid` auth host, a dummy
key, and an ephemeral URLSession with a catch-all URLProtocol. The API client uses
the same intercepted transport. Explicit fixture launches also register the
catch-all protocol for default URLSessions, including native AsyncImage. Explicit
fake proposal and asset requests are handled locally; every other unknown request or write is rejected and increments
a test-visible failure counter. Nothing is forwarded to a server. Tests
assert the counter remains zero before terminating each launch.

The data manager loads a synthetic festival directly instead of reading/writing
the festival cache. Most fake profiles have no avatar URL; the avatar scenario
uses an `.invalid` image host intercepted with a synthetic PNG. The fixture badge has
no remote artwork or legacy logo key. No personal credentials, Keychain resets,
uninstalls, or simulator resets are needed. Fake session tokens exist only in
memory. Large text and light/dark overrides are scoped to the fixture view and do
not change simulator settings or saved app preferences.

Contribution scenarios present the real festival editor and schedule screens.
`RENFO_UI_TEST_RUN_ID` identifies a fresh UUID directory under the app's temporary
`RenfoUITests` folder and a separate legacy-retry preferences suite. The directory
survives app termination so recovery tests read real binary journals after relaunch,
without opening the production contribution directory or personal retry receipts.
Each test gets a new run ID. Remaining temporary journals are fixture-only debug
artifacts; successful proposals remove their journals through the normal service.
The upload scenario prepares tiny synthetic PNGs through that service: the logo
succeeds, the map fails, and only the map remains on disk. Native photo/file
chooser cancellation is exercised without selecting personal items. Fixture menu actions supply synthetic photo data or a temporary file to
the production image-validation/replacement path; actual library selection and
permission dialogs remain outside this coverage.

## Coverage

- Guest email/password sign-in, disabled empty submission, Next focus, Sign Out,
  and cleared password state.
- A failed profile read retaining the signed-in session; Retry restoring the
  profile and enabling Edit.
- Account Next, keyboard dismissal, and Cancel preserving the saved profile.
  Dismissal controls appear only while focused and have a 44-point touch height.
- Delayed submission loading, history-to-detail navigation, and hidden review
  access for a member.
- Editor queue access, published/proposed comparison, and reviewer-notes keyboard
  dismissal. Review decisions use fixture proposals only.
- Largest accessibility text size: full-width inputs, a single-column badge
  gallery, year-button touch height, and navigation to a historical check-in date.

- Festival editing: disabled unchanged submission, preserving a draft when
  dismissing the discard popover, and explicitly discarding it without a write.
- New schedule proposals: name/year/timezone, opening dates, setting hours and
  clearing unknown closing hours, required evidence, and the final API payload.
- Interrupted edit recovery after app termination: exact original request body
  and idempotency key, locked fields, successful retry, and journal removal.
- Partial upload recovery after app termination: no duplicate proposal or
  already-acknowledged logo; only the remaining map is sent and the journal clears.

- Creation required fields, cancellation, successful submission, and uncertain
  creation recovery across relaunch. Selecting a matching proposal requires
  confirmation; cancelling it sends nothing and confirming sends only saved files.
  No-match recovery keeps the journal until an explicit local discard.
- Attachment photo/file replacement, corrupt-image rejection without losing the
  prior selection, removal, and native chooser cancellation.
- Check-in sign-in gating, injected location denial/timeout without any POST, API
  rejection and retry, duplicate attendance, and earned-badge navigation. Fixtures
  return location outcomes before Core Location requests permission or samples.
- Account failed username save and retry, automatic banner dismissal, password
  mismatch and successful password save with cleared fields, and crop cancellation,
  upload failure/retry and avatar removal. Avatar selection bypasses the library
  but uses the real crop view, image processing, profile service and session store.
- Approval/rejection confirmation cancellation, final decisions, refreshed review
  feedback/counts, bulk selection and a mixed-success batch. All decisions stay
  within the intercepted transport; no live proposal is reviewed.
- History failure/retry, status filtering and reviewer feedback; existing-season
  loading retry, opening cancellation/discard, and visitor schedule disclosure.
  Published dates load once; an empty season response leaves no empty Form card.
- Festival search/selection and back navigation, incoming custom-scheme link
  replacement, failed/unavailable listings, retry and return navigation. Missing
  link refreshes are fixture-only and never open the personal festival cache.

These are interaction and layout invariants, not pixel snapshots. Request-contract
and account-race scripts remain separate; UI tests do not replace them or verify
live Apple sign-in, photos, Universal Links, spoken VoiceOver, map gestures, or
real-device behavior.

References: [Apple UI automation](https://developer.apple.com/documentation/xcuiautomation/xcuiapplication)
and [Supabase custom storage/session options](https://supabase.com/docs/reference/swift/initializing).

## Verified October 2, 2026

On iPhone 17 / iOS 26.5, all six UI tests passed with zero unexpected fixture
requests. The eight account request-contract checks and two session-race checks
also passed. Signed Debug and Release simulator builds succeeded without compiler
warnings; the Release binary contains neither the fixture launch flag nor its
fake auth data or root view. Relaunching the normal app retained the personal
session, and the festival list/map, avatar, detail artwork, weather, and location
map rendered successfully.

The initial run emitted `Invalid frame dimension (negative or non-finite)` in
five tests. Follow-up checks isolated it to the account and individual-review
`.keyboard` toolbar path on iOS 26.5: delaying toolbar creation until focus moved
the warning from navigation to keyboard opening. Those screens now use a native
SwiftUI `safeAreaBar` shown while an input is focused, retaining trailing Done
controls with 44-point touch targets and no submission behavior. No warnings are
suppressed. The test scroll helper brings controls fully into view before tapping
so tall accessibility-size cards cannot be tapped beneath the fixture marker.

The suite retains light-mode account and dark-mode reviewer keyboard screenshots
for visual inspection. Physical-device testing remains deferred.

After the fix, all six UI tests passed with zero runtime warnings or unexpected
fixture requests. The normally signed simulator build passed, and the keyboard
screenshots confirmed the trailing controls in light and dark mode. The normal
app retained its personal session and avatar after the fixture runs.

Layout reference: Apple's [safeAreaBar](https://developer.apple.com/documentation/swiftui/view/safeareabar(edge:alignment:spacing:content:)).

## Contribution coverage verified October 2, 2026

The expanded suite has ten UI tests. Nine passed in the combined run; the
large-text badge test passed on a focused rerun after restoring its read-only
label visibility check. Buttons and inputs still require full visibility before
tapping. These runs emitted no runtime warnings or unexpected fixture requests.
The contribution, festival-schedule, and schedule-submission scripts passed all
34 grouped checks; Node reported existing module-type advisories in the backend
imports.

Signed Debug and Release simulator builds passed without compiler warnings. The
Release executable excludes the fixture launch flag, run ID, fake token, upload
failure text, and root view. The normal app retained its session and avatar; the
festival list/map, detail artwork, weather, and location map rendered correctly.
The retained upload-recovery screenshot shows locked fields and a single remaining
file. No live submissions or uploads were made. Physical-device and chooser
testing remain deferred.

## Expanded workflow coverage verified October 2, 2026

All 31 UI tests passed across the combined run and focused groups on iPhone 17 /
iOS 26.5, with zero unexpected fixture requests or frame warnings. The combined
run was interrupted after a nested-sheet scroll loop; focused groups completed
the remaining tests. Harness fixes select the Website input rather than its
separate label, measure the frontmost navigation bar and visible footer, and use
short drags to avoid overshooting tall accessibility rows. The affected tests
passed on rerun. All ten request-contract/session scripts passed 90 grouped
checks; existing Node module-type advisories remain.

Coverage exposed two production presentation issues. Creation recovery is now
presented by the owning creation screen rather than a transient Form section.
Visitor schedules use an owned store so conditional rows cannot suppress loading
or repeatedly restart the request. Tests verify one season fetch, cancelled
openings and unknown closing hours, and no empty card after an empty response.
The existing native Form row layout is retained. Creation and bulk-review inputs
also use focused native keyboard dismissal bars.

Normally signed Debug and Release simulator builds succeeded with no Swift
compiler warnings. The Release executable excludes the fixture launch flag,
run ID, fake token, root view, image host and fixture menu/error text. The normal
app retained its personal session and avatar; the map, festival detail artwork,
schedule rows, weather and location map rendered correctly after fixture testing.
No live writes were made.

Remaining manual coverage is live Apple sign-in, actual photo-library selection
and permission dialogs, real location accuracy/permissions, system Universal
Link handoff, spoken VoiceOver and map gestures. Physical-device testing remains
deferred at the user's request.

## Account and crop presentation verified October 5, 2026

Five focused UI tests passed for account role/email placement, badge attendance
counts and selected-year accessibility, large-text badge navigation, attachment
replacement/native chooser cancellation, festival navigation, and avatar crop
cancellation/retry/removal. The crop test now exercises actual pinch and drag,
zoom buttons, directional positioning and reset using a non-square synthetic
image. Retained screenshots show the circular crop boundary and dimmed exterior,
tinted selected laurels, per-festival year counts, Settings profile presentation,
and full-width native image-row separators. Fixture requests stay intercepted;
no live profile updates or uploads are performed by these tests.

## Badge Gallery verified October 5, 2026

The simulator build and two focused UI tests passed for the admin-only Settings
gallery and existing account badge presentation. The gallery previews published
festival artwork without attendance years; member and editor accounts have no
gallery entry. A read-only check using the existing simulator session confirmed
that real artwork loads in the grid and detail preview. No live writes were made.

## Friend links focused verification (pending hosted native run)

The synthetic Friends entry verifies generating and revoking a ten-minute
QR link, explicitly previewing the intended candidate and retrying the
same friend-request receipt after an interrupted response. A separate
native People tab case uses accessibility text size and verifies the QR,
Share control, and preview are reachable without sending a friend request.
No real friendship, camera permission or location sample is used.

## Party rendezvous focused verification (pending hosted native run)

The synthetic Party flow verifies a user-selected stationary map center,
same-revision retry after a lost mutation response, self-reported arrival and
undo, clearing the point, and no live location sharing. A separate native
People tab accessibility case checks that the meeting spot entry, map editor,
name field, center selection and Save/close are reachable at accessibility
text size without writing the draft. No live locations or real-world
meeting spots are created.
