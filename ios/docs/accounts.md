# Native account workflows

The iOS Account form follows the original web client's account hierarchy using
native SwiftUI Form, PhotosPicker, AsyncImage, SecureField, Slider, and sheet
presentation. Profile data comes from the API; Supabase Auth continues to own
sessions, Apple/email-password sign-in, and credential changes.

## Contracts

- `POST /api/profile`: initialize the authenticated profile without replacing a
  saved username. Simultaneous initialization calls share one request.
- `GET /api/profile`: read the profile.
- `PATCH /api/profile`: update username only. Preserve server conflict messages.
- `POST /api/profile/avatar`: multipart `avatar` field containing a cropped PNG,
  at most 5 MB. The API performs its final transformation and R2 storage.
- `DELETE /api/profile/avatar`: remove the avatar.
- Resolve `avatar_url` against the API origin and retain its version query.
- Account deletion retains the existing authenticated `delete_user` RPC because
  the Worker does not expose an account deletion route.

Each profile request uses the initiating session's bearer token. Session revisions
and account generations prevent delayed reads/writes from replacing another
account's state. Profile loading failure preserves the authenticated session and
shows a retry action. The verified Auth email takes precedence over profile email.

Photo changes save immediately, independently of the account Save button. Photos
are downsampled and orientation-normalized before a square crop is exported;
transparent pixels are preserved. Crop position and zoom use native sliders.

Username, password, and email saves are separate operations. Completed steps are
reported if a later step fails. Password fields are cleared after saves/failures,
account switches, cancellation, and leaving the screen. Email confirmation notices
survive token refresh; pending email is read from Auth. Returning to an active
Account screen or pulling to refresh fetches the updated Auth session and profile.

Save feedback uses the shared AlertOverlay banner and dismisses after 1.5 seconds;
the notice is consumed so it does not reappear when editing or navigating back.
Pending email confirmation remains available separately from transient feedback.
In edit mode, the photo picker opens from a camera overlay on the avatar. Email
and password sign-in appears before Apple, with labeled native fields, Next/Go
keyboard actions, and a separate Sign In action row.

Existing web email/password accounts can sign in natively. Apple sign-in remains
available. This change does not automatically merge accounts or link identities,
and does not add registration or password recovery. No native auth callback or
redirect allowlist change is introduced. Email changes use the existing configured
confirmation destination; validate that destination with a test account before
release, including the web landing after confirmation.

## Verification

From the repository root, run:

```sh
./ios/scripts/test-account-contracts.sh
```

The standalone Swift harness intercepts all requests with URLProtocol and exercises
concurrent initialization, token scoping, relative/versioned avatar URLs,
username-only writes, multipart uploads, removal, oversize rejection, conflict
messages, and malformed successful responses. It uses no real account or network.
The same command also compiles the production SessionStore logic with isolated
auth fixtures and checks an auth event arriving during sign-in's profile load,
plus sign-out invalidating a late profile response. Ignored same-account auth
events must not supersede the in-flight load or require a manual retry.

Before release, validate with an authorized test account on Simulator or device:

1. Apple sign-in, existing email/password sign-in, session restoration, and sign-out.
2. Username updates, conflicts, and profile-read failure/retry. A profile failure
   must not look like an authentication failure or overwrite an existing name.
3. Opaque and transparent photos, portrait/landscape orientation, crop positioning,
   cancel/reset, upload, removal, and matching web/iOS avatar display.
4. Password updates and partial save failures. Retry must not resubmit a saved
   password; inspect notices after auth refresh and return navigation.
5. Email changes with both confirmation inboxes. Show the existing verified email
   until confirmed, then refresh it when returning to the Account screen.
6. Sign-out/account changes during delayed requests. No other account's avatar,
   role, username, password draft, or confirmation notice may appear.
7. Dynamic Type, VoiceOver labels, keyboard behavior, and light/dark appearance.
8. Festival list/detail loading, festival images, weather, and map behavior after
   signing in/out, since these continue to share the existing API client/session.

A successful build and request harness do not verify live credential operations,
photo rendering, or the deployed confirmation configuration.

## Simulator session persistence

Use the normal Xcode signing configuration when building an app that will be
installed and launched in Simulator. Do not pass `CODE_SIGNING_ALLOWED=NO` to
runtime/auth verification builds. Keep the same bundle identifier and simulator,
and update the installed app without uninstalling it or erasing simulator data.
For a simple relaunch, stop and launch the existing app without rebuilding.

On 2026-10-02, a signed-in session survived both a controlled stop/launch and a
normal Xcode build/install/launch on the iPhone 17 iOS 26.5 simulator. Earlier
sign-outs coincided with installs built with signing disabled; signing/Keychain
identity is the leading explanation, but no specific Keychain error was captured.
No production auth-storage change was needed. Supabase's default Keychain storage
remains in use; personal passwords are not stored in repository configuration.

If this recurs under normal signing, record the reproduction step and inspect
storage/refresh errors. Diagnostics must report error categories or status codes
only, never session data, tokens, passwords or full SDK request logs.
