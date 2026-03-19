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
