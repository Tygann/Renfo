# Renfo iOS

`ios/` owns the native SwiftUI app and widget targets.

## What lives here

- SwiftUI views and app flow
- native services/managers/repositories
- app assets and Xcode project configuration
- widget targets

## Source organization

- `Renfo/App/`: app entry point and root composition.
- `Renfo/Features/`: FestivalBrowser, FestivalDetail, Contributions, Submissions,
  Account, Badges, Merchants, and Settings. Keep feature-specific views, state,
  models, and services together.
- `Renfo/Core/`: shared networking, festival models/repositories, images,
  location, and persistence. Shared widget source files remain here with explicit
  membership in both targets.
- `Renfo/SharedUI/`: reusable components, modifiers, styling, and extensions.
- `Renfo/Resources/`: assets, app icon, and preview assets.
- `Renfo/UITestSupport/`: Debug simulator fixtures.
- `Renfo/Development/`: historical screens in `Archive/` and prototypes in
  `Experiments/`. Existing target membership is preserved; these folders are not
  evidence that a file is unused. Audit callers before removing code.
- `RenfoWidget/`: widget target.
- `Tests/`: script-driven contract/unit tests and fixtures, visible in Xcode
  without app target membership.
- `UITests/`: XCTest UI test target.

Keep Xcode groups aligned with disk folders. Put feature-owned code beside its
feature and move only broadly reused code into Core or SharedUI. Backend contracts
and business rules remain owned by `api/`.

`Renfo/Info.plist` and `Renfo/Renfo.entitlements` retain their existing paths.
The root `Renfo.icon` is retained separately from the app's referenced icon bundle.
Run the focused checks in `scripts/test-*.sh`; `test-ui.sh` requires a simulator
UDID and `check-widget-bundle.sh` requires a built app path.

## Release notes and history

Set the release version in Xcode under **PROJECT → Renfo → Build Settings →
Marketing Version**, for both Debug and Release. The app and widget inherit this
shared setting. Editing Version under the app target's General tab creates a
target override and can leave the widget on the previous version.

For TestFlight or App Store updates, ask Codex to prepare notes for the version
and build being uploaded. The [release workflow and history](docs/releases/ReleaseHistory.md)
defines how to compare changes, generate copyable notes, and log confirmed uploads
and submissions. This is an on-request workflow; it does not monitor App Store Connect.

## Adaptive festival browser

The combined map/list view presents one persistent, draggable festival sheet over
an interactive map. On iOS 27 and later, `presentationPlacement(.leading)` anchors
the floating sheet at the leading edge in wide layouts. Compact layouts retain
the bottom sheet. The native grabber moves between the short, medium, and large
height detents, and festival details use standard push/back navigation inside the
sheet. Opening details expands the sheet; going back preserves the map selection
and camera position. The map accepts background interaction only at the short and
medium detents.

The deployment target remains iOS 26; that version retains the original system
sheet placement. Build with Xcode 27 or later to include leading placement support.
