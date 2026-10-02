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
the same intercepted transport. Unknown requests and writes are rejected locally,
never forwarded to a server, and increment a test-visible failure counter. Tests
assert the counter remains zero before terminating each launch.

The data manager loads a synthetic festival directly instead of reading/writing
the festival cache. Fake profiles have no avatar URL, and the fixture badge has
no remote artwork or legacy logo key. No personal credentials, Keychain resets,
uninstalls, or simulator resets are needed. Fake session tokens exist only in
memory. Large text and light/dark overrides are scoped to the fixture view and do
not change simulator settings or saved app preferences.

## Coverage

- Guest email/password sign-in, disabled empty submission, Next focus, Sign Out,
  and cleared password state.
- A failed profile read retaining the signed-in session; Retry restoring the
  profile and enabling Edit.
- Account Next, keyboard dismissal, and Cancel preserving the saved profile.
- Delayed submission loading, history-to-detail navigation, and hidden review
  access for a member.
- Editor queue access, published/proposed comparison, and reviewer-notes keyboard
  dismissal. Tests do not approve or reject proposals.
- Largest accessibility text size: full-width inputs, a single-column badge
  gallery, year-button touch height, and navigation to a historical check-in date.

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

Five UI tests emitted the runtime warning `Invalid frame dimension (negative or
non-finite)` during navigation. Their assertions passed; the warning's source is
unresolved and is not suppressed. Physical-device testing remains deferred.
