# Private social messaging

The first implementation is text-only accepted-friend and active-guild messaging. It is not public chat, an invite route, a location feature, or end-to-end encrypted messaging. The normal backend stores text for delivery and explicit moderation.

## Authorization and lifecycle

- POST `/api/messages` only, with the existing Renfo Supabase bearer token. The Worker obtains the actor from the authenticated session, not a body field. No-store, bounded body, explicit response allowlist.
- New `renfo_messages_private` tables have RLS enabled and no public, anonymous, authenticated, or Realtime grants. The only exposed command and purge RPCs are security-invoker functions granted to service_role only. They revalidate active accounts and relationship/membership on every operation.
- Direct messaging requires an accepted existing friendship. Removing or blocking ends direct history and preference access for both participants; re-friending cannot restore old transcripts. A guild thread requires current guild membership, and its visible history begins at the current join time. Blocking hides both sides' messages in a shared guild without exposing unrelated private information. Leaving clears per-user conversation preferences; account deletion cascades messages and report snapshots.
- No message attachments, links rendered as plain text, no public user IDs beyond existing authorized social scope, no conversation previews outside authenticated clients. No disk or service-worker transcript cache. Only an unconfirmed message's identifier/body is retained in process memory for same-owner retry.
- Sends use a client-generated UUID and matching body; duplicate retries acknowledge the same row. Mismatched IDs return conflict. Removed content becomes an immutable-ID tombstone while the conversation exists, preventing replay. The server applies the existing narrow prohibited-content filter and send/report/poll limits; this is not a substitute for moderation.
- Report a visible message by ID. Only that deliberately reported text is copied into the private moderator queue. App administrators can dismiss a report or remove the reported message after confirmation; ordinary users cannot inspect the queue. Reviewed snapshots are cleared after 30 days by the existing hourly privacy cleanup job. Reports are not automatically forwarded to third parties.
- In-app unread and mute preferences are per owner and thread. Read acknowledgements advance monotonically and do not reveal read receipts to another person. No remote notification provider is configured by this implementation.

## Contract

`{op,kind:"friend"|"guild",targetId}` targets a conversation by its existing accepted friend or guild ID. Operations:

- `list`, optional `beforeId` + exact `beforeAt`: latest-first 30 items, `hasMore`, `muted`, `unread`. An authorized untouched conversation has a confirmed empty list.
- `send`, `messageId` UUID + trimmed body 1–2000 chars; `{ok,id}`. Unconfirmed send retries use the same UUID/body.
- `read`, visible `messageId`: advance that owner's read cursor only.
- `mute`, boolean `muted`: return confirmed preference.
- `report`, visible non-self `messageId` and `reason` (harassment, objectionable, spam, other). Repeated report of the same message is idempotent.
- `inbox`, optional `beforeId` + exact `beforeAt`: authorized conversations with visible messages only, 30 per page, title/date/mute/unread; no message body.
- `reports` and `resolve` (administrator only): pending snapshots (max 20) and `reportId`, `action:"dismiss"|"remove"`. Moderator has no access to unreported transcripts.

Status mapping: 401 sign in, 403 moderator denial, 404 conversation/target unavailable, 409 refresh required (e.g. conflicting send), 429 retry later, 503 unconfirmed transport/server failure. Client removes settled private content on authoritative denial or inactive account, and preserves an ambiguous write's exact receipt.

## Delivery and verification

Reconcile production migration history and actual social objects before applying new `20270102045042_private_social_messages.sql`; do not reapply historical migrations. Apply schema then verify RPC grants, non-member/pending/anonymous/block/delete, report moderation, and cleanup on disposable data before deploying matching Worker. Required focused native tests: actual People/Friend and Guild navigation, retry with same message UUID, unread/mute, report and revocation; check folded/wide, large text and background revalidation. Dev Web tests need both mobile widths and WebKit; keep public site unchanged until separately approved. No TestFlight or public backend rollout merely because this migration exists.

## Shared optional notification transport

The initial messaging batch has no live provider. An additive shared device registration and APNs outbox candidate is documented in [private notification delivery](private-notifications.md); keep its activation gated until signed physical-device and transport verification. Guild announcements share the same optional transport rather than independent paid services. Event reminders use local calendar/notification scheduling separately.

- Add explicit per-account/device opt-in, APNs device-token registration through the same authenticated Worker, and service-role-only token storage with deletion/revocation on sign out, permission loss, device/account change and account deletion.
- Build an idempotent bounded outbox with recipient, topic, target/event ID and retry metadata, never message text. Eligibility must be rechecked at delivery for friendship, membership, blocking, mute and preference; do not deliver based on stale membership or an expired device lease. Service logs contain fixed outcomes only, never provider tokens/content.
- Generic payload ("New activity in Renfo") by default, no sender, guild name, coordinates, message body or other private lock-screen text. Tap opens authenticated Messages or the permitted guild destination; server revalidates content on entry. Device notifications remain disabled until verified.
- Apple's APNs requires HTTP/2 + TLS and token auth using a dedicated app/team-scoped APNs provider key. A short-lived JWT is generated and refreshed server-side; credential must never enter the app or Git. Verify the actual outbound HTTP/2 path: Cloudflare Worker fetch supports HTTPS subrequests but the docs do not explicitly guarantee direct APNs HTTP/2 for this origin. Do not assume compatibility or adopt paid infrastructure. Proof in an isolated approved environment and physical TestFlight device is required, including sandbox/production environment matching, stale/410 response token removal, retry and revocation. Do not reuse the Sign in with Apple key.
- Official references: [APNs connection](https://developer.apple.com/documentation/usernotifications/establishing-a-connection-to-apns), [APNs token authentication](https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns), [provider requests](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns), [Cloudflare fetch](https://developers.cloudflare.com/workers/runtime-apis/fetch/). Confirm current included service allowances before choosing the provider executor.
