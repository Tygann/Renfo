# Renfo iOS

`ios/` owns the native SwiftUI app and widget targets.

## What lives here

- SwiftUI views and app flow
- native services/managers/repositories
- app assets and Xcode project configuration
- widget targets

## Key files

- `Renfo.xcodeproj`
- `Renfo/RenfoApp.swift`
- `Renfo/Views/`
- `Renfo/Services/`
- `Renfo/Networking/`
- `Renfo/Managers/`

## Notes

- Keep backend contracts and server-side rules in `api/`.
- Prefer thin views and centralized services/managers inside the app target.
- Be deliberate with `project.pbxproj`; many files under `Archive/` and `Testing/` are still referenced by the project.

## Adaptive festival browser

The combined map/list view presents one persistent, draggable festival sheet over
an interactive map. On iOS 27 and later, `presentationPlacement(.leading)` anchors
the floating sheet at the leading edge in wide layouts. Compact layouts retain
the bottom sheet. The native grabber moves between the short, medium, and large
height detents, and festival details remain inside the sheet's navigation stack.

The deployment target remains iOS 26; that version retains the original system
sheet placement. Build with Xcode 27 or later to include leading placement support.
