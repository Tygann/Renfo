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

## Release notes

- For each tester-visible iOS change, including API changes that affect the app, update `ios/TestFlight/WhatToTest.en-US.txt` in the same change. Keep concise tester-facing changes and focused checks for the upcoming build. Compare against the newest confirmed TestFlight build's source and retain other changes still pending for that build.
- Xcode Cloud reads this file when distributing the build to TestFlight. For an authorized upload outside Xcode Cloud, use the same text in that exact build's What to Test field in App Store Connect. Verify it was saved before calling notes published.

- When asked to prepare TestFlight or App Store update notes, follow `docs/releases/ReleaseHistory.md` relative to `ios/` for the workflow, note style, and entry template.
- Put pasteable user-facing copy in a fenced `text` code block.
- Use the latest confirmed uploaded-build entry for the target channel as the comparison boundary. App Store notes must cover changes since the previous App Store build, including intervening TestFlight changes. Review iOS changes and any API changes that affect that build's user experience; exclude web-only work and backend changes not available to that build.
- Save prepared notes as a draft; record an upload or submission only when the user confirms it. Drafts do not advance the uploaded-build boundary.
- Log the version, build, channel, confirmed dates/status, source commit, and finalized notes. Do not infer an upload from Xcode version settings or invent historical releases.

## Files to treat carefully

- `Renfo.entitlements`
- `Renfo/Features/Account/SessionStore.swift`
- `Renfo/Features/Account/AccountView.swift`
- `Renfo/Features/Contributions/FestivalEditView.swift`

## Simulator authentication checks

- Use normal Xcode signing for builds installed/launched in Simulator; do not pass `CODE_SIGNING_ALLOWED=NO` for runtime or auth checks.
- Prefer stop/launch of the installed app when only a relaunch is needed. Preserve the simulator, bundle identifier and app data during session-persistence checks.
- Never log tokens/session bodies or store personal login credentials in repository configuration.
