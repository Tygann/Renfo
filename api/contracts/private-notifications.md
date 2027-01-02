# Optional private device notifications

**Status:** additive registration/outbox/provider-source candidate; no
provider credentials, verified APNs transport, new cron schedule or actual
device delivery. The feature does not send anything unless both explicit
Worker runtime gates and a verified environment-specific provider key exist.
User-controlled in-app unread/mute continues working independently.

## Explicit consent and device ownership

- Account → Notifications offers three independent default-off categories:
  direct messages, guild messages, guild announcements. Announcements also
  require the separate per-guild member opt-in. Device permission is requested
  only in response to Enable Notifications. No permission prompt, registration,
  or network token upload on a guest/shared/unverified provider. The existing
  development APS capability is parameterized for Debug `development` and
  Release `production`; verify the actual archive/signing entitlements before
  using either environment. Use Apple's correct endpoint for each token;
  never route a production token to sandbox or vice versa.
- One installation UUID plus cryptographically random 256-bit revocation
  proof and monotonic generation is stored in the non-sync, device-only
  Keychain. Do not persist an APNs device token on the phone. UIKit registers
  after explicit permission and on future active app launches/renewals for
  the same opted-in account. The server confirmation—not optimistic UI—owns
  the registered state. The provider lease lasts 14 days; refresh on active
  app launch or six-hour continued activity, not on every tab.
- First create a reservation with authenticated owner and proof, before
  requesting an APNs token. This fences a racing logout even before the first
  token registration completes. Register an incremented generation, exact
  environment, token and selected categories. A new account on the same
  installation requires fresh explicit opt-in and proof; newer generation
  atomically revokes old ownership and queued deliveries. Old requests cannot
  restore a newer/tombstoned binding. Device-token collision with another
  still-active installation fails closed, not blind reassignment. Eight
  active installations per account and 40 reserve/register operations per
  15 minutes are anti-abuse bounds, not a TestFlight restriction.
- Sign out/account deletion/account switch/permission loss/disabling locally
  unregisters APNs and removes only delivered remote alerts (not local event
  reminders). Revocation uses the same installation proof plus a newer
  generation; no credential or login session retained for retry. A short
  attempt occurs before normal logout, but failure never blocks sign-out.
  Persist the pending capability if offline and retry on next app activation.
  The server clears token, owner, preference and outbox, and retains only a
  generation tombstone for 30 days. Account deletion is FK-cascaded.
  Offline logout cannot guarantee immediate server round-trip; the OS local
  unregister, generic content and expiring lease are important safeguards.
  An already delivered alert cannot be recalled by the server.

## Private API and delivery authorization

- POST `/api/notification-device`, bounded request and no-store response:
  `available` checks signed-in actor/environment and runtime gates;
  `reserve` requires owner auth, environment, installationId, proof,
  generation; `register` also requires APNs deviceToken and exactly typed
  directMessages/guildMessages/announcements booleans (at least one true).
  `revoke` accepts only the installationId/proof/generation capability even
  after session expiry. It returns a generic acknowledgement irrespective of
  unknown identity/proof, and cannot read or authorize registration. The
  Worker obtains the registered actor from Supabase Auth, not supplied body.
  No tokens, proof hash or owner are returned.
- `renfo_notifications_private` uses RLS on every table with no client grants,
  private service-role RPCs and no Realtime exposure. Random proof is stored
  as SHA-256; APNs token stored only in the private service schema. User
  and installation deletion cascades queued recipient/sender rows; hourly
  cleanup clears expired leases, ephemeral outbox rows and tombstones.
- Messages enqueue only on first accepted send insertion. Direct alerts
  require accepted friendship; guild messages require current membership
  and join-time visibility. Guild announcements enqueue only at the first
  owner/admin pin of a normal feed post (not event posts). A stable post-ID
  event tombstone prevents repin spam; existing pinned posts are not backfilled.
- At enqueue **and immediately before provider call**, verify active accounts,
  device binding/generation, lease, selected topic, current friendship or
  membership, bilateral blocks, source message/post existence and visibility,
  muted/read state, and guild announcement preference. If a preference or
  membership is revoked between claim and send, release no device token.
  Claim API returns only event/claim IDs; preflight is privileged and returns
  token and opaque collapse ID only for still-eligible deliveries. A race
  after the final preflight cannot be undone; payload privacy intentionally
  prevents personal content exposure.
- Delivery is intentionally best effort, not an exactly-once promise. APNs
  receives only `{"aps":{"alert":{"title":"Renfo","body":"You have new activity."},"sound":"default"}}`,
  no sender, guild, message, location, unread count, private route or user ID.
  Tapping launches Renfo; authenticated in-app destinations revalidate access.
  APNs expiration 0 prevents provider-side delayed storage. An opaque hash
  collapses repeat alerts for the same installation/thread. Source event and
  installation IDs dedupe enqueue. Ambiguous responses or interrupted
  in-flight sending are **not** automatically replayed; safe claims that
  never reached preflight may be reclaimed. Retries are bounded to
  explicit throttling / 5xx and expire after 30 minutes; invalid 410/tokens
  revoke only the matching generation, never a newer registration.

## Included infrastructure and activation

1. Reconcile and test schema migrations, grants, account deletion and cron
   cleanup on disposable fixtures: existing Friends/Guilds/feed, private
   messages (`20270102045042_private_social_messages.sql`), notification schema
   (`20270102045247_private_social_notifications.sql`), and announcement
   preferences (`20270102044515_guild_announcement_preferences.sql`). They
   are additive; never blindly reapply an earlier production ledger.
2. Confirm an APNs-specific provider key scoped to `com.tyler.Renfo` and
   the correct environment. Do not reuse Sign in with Apple .p8 or App Store
   Connect key. The provider key must stay in authorized Worker encrypted
   secrets, never in Git/client/console. Use shared team/topic settings
   `RENFO_APNS_TEAM_ID`, `RENFO_APNS_TOPIC`, and environment-specific
   `RENFO_APNS_DEVELOPMENT_KEY_ID` / `RENFO_APNS_DEVELOPMENT_PRIVATE_KEY`,
   `RENFO_APNS_PRODUCTION_KEY_ID` / `RENFO_APNS_PRODUCTION_PRIVATE_KEY`.
   Only install the approved key/environment; do not add paid resources.
3. Apple requires HTTP/2 and TLS. Cloudflare Worker fetch documents
   HTTPS subrequests but does not promise this actual outbound origin
   supports APNs HTTP/2. Prove the outbound protocol with an isolated, approved provider/device
   setup. If actual delivery requires the gates, enable them only in an
   isolated verification environment with a disposable database and approved
   test device after the HTTP/2 connection is confirmed. Do not mark the
   canonical Worker transport verified until the same implementation has
   delivered to the signed physical test device. Do not send a real push
   without approval. If Worker fetch fails protocol
   requirements, evaluate another existing included executor; don't
   provision paid services without authorization.
4. Turn on `RENFO_APNS_ENABLED=true` only **with** the verified transport
   gate and correct credentials. Add the reviewed second cron
   `*/2 * * * *` alongside the existing `0 * * * *` only then. The Worker
   distinguishes cadence and does not run hourly monitors every 2 minutes.
   No new cron is provisioned by this candidate. Ten deliveries per wake
   cost at most 31 external subrequests, below the current Free 50 limit;
   720 scheduled invocations/day maximum is small relative to Free
   100,000 requests/day, shared across the user's Workers. Existing KV is
   reused solely for a provider JWT encrypted under the provider key,
   refreshed around 45 minutes (no raw provider JWT in KV). Do not write
   a KV marker every wake: that alone would consume most of the included
   write allowance. Runtime metrics contain only fixed counts. Verify
   actual usage and CPU limits after enabling; if budget is tight, reduce
   cadence/batch rather than incurring additional charges.
5. Prove on signed physical iOS development and intended internal TestFlight
   production token: opt-in prompt, denied permission, no prompts on cold
   launch, revocation, logout/account switch/offline retry, mute/read/block/
   membership opt-out between claim and delivery, 410, generic lock screen,
   no real content or identifiers. Use disposable synthetic accounts and
   user-approved own test device; WebKit and native UI/Signing checks remain
   separate. A valid OS registration alone does not prove remote delivery.
   Until then the Account screen reports device notifications unavailable.

Official current references:
[Register device](https://developer.apple.com/documentation/usernotifications/registering-your-app-with-apns),
[Request permission](https://developer.apple.com/documentation/usernotifications/asking-permission-to-use-notifications),
[APNs connection](https://developer.apple.com/documentation/usernotifications/establishing-a-connection-to-apns),
[APNs token authentication](https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns),
[APNs provider request](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns),
[Workers fetch](https://developers.cloudflare.com/workers/runtime-apis/fetch/),
[Workers limits](https://developers.cloudflare.com/workers/platform/limits/).
