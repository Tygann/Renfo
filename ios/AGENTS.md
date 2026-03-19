# Renfo iOS

## Scope

- `ios/` contains the native SwiftUI app and widget targets.
- iOS should consume backend contracts from `api/`; do not re-home backend logic here.

## Architecture preferences

- Prefer thin `View`s and reusable service/repository layers.
- Centralize API/network logic, auth/session handling, asset URL generation, and weather fetching in services/managers rather than views.
- Preserve current UI unless explicitly asked to redesign it.

## Important conventions

- Prefer idiomatic Swift and SwiftUI patterns.
- Be careful with async bridging and continuation correctness.
- Touch `project.pbxproj` only when needed.
- Avoid entitlement changes unless explicitly required and validated.

## Validation

- After non-trivial changes, validate festival list loading, detail loading, image loading, weather behavior, map behavior, and auth.
- If iOS behavior must change because of an API contract update, call that out explicitly.

## Files to treat carefully

- `Renfo.entitlements`
- `Models/SessionStore.swift`
- `Views/AccountView.swift`
- `Views/FestivalEditView.swift`
