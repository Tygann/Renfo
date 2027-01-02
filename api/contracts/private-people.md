# Private People and Party invitation previews

This additive capability is available to ordinary signed-in nonanonymous accounts when the necessary RPC exists. Old clients can keep using the existing Friends and Meetups API. The optional `peopleEnabled: true` in authenticated `POST /api/friends` availability confirms the People RPC is present and available. A missing field means unavailable, not permission to fall back to automatic location sharing.

## People

Authenticated `POST /api/people`:

* `state`: current accepted-friend list, with locations only if that friend explicitly granted the requesting user access. Merely accepting friendship or joining a Party never creates a live grant.
* `start` with `targetId` and current `revision`: bounded four-hour maximum directed grant, 35-second foreground lease; rotates revision. Requires an explicit user action for that exact friend. A grant is not reciprocal: the recipient may see the sharer without disclosing their own location. Never auto-start/restart.
* `location` with `targetId, revision, latitude, longitude, ageMs`: exact current grant, finite three-decimal coordinates, age 0–10 seconds. Renews only within original grant, sample expiry ≤20 seconds; duplicate rapid submissions do not renew or replace samples.
* `stop` with `targetId`, or `stop_all`: immediately clears granted location and rotates revision. Clients must also clear their own local display immediately on stop, stale/error, offline, background, owner change or permission failure; they must not retry stale starts, or continue sending while inactive.

Each successful response has `{ members, serverNow }`. Members have `id, alias, avatar_url, revision, leaseUntil, grantUntil, sharing, location`. `revision`, `leaseUntil`, and `grantUntil` describe **caller's grant to that member**, not the reverse. Every accepted edge has initial random, disarmed revisions. `sharing` and `location` describe **member's grant to caller**. Location is null unless that grant, foreground lease and last coarse sample are all fresh; when present it contains latitude, longitude and expiresAt. Age client data with server time and elapsed request time, using a monotonic deadline of at most the remaining returned freshness; always clear stale response state. Rendering or reading People does not require location permission. No background location or historical location trail.

Private schema with RLS, no direct anon/authenticated grants, no Realtime publication. Fixed-op SECURITY INVOKER functions callable only by service role; Worker always uses server-verified nonanonymous identity and normal maintenance switch. Recheck actual account existence, accepted mutual friendship and blocks per request. Accepted-edge deletion or account deletion cascades grants; re-friending generates new revisions, not prior location. Existing hourly cleanup deletes residual coordinates/expired grant state; stale data is inaccessible immediately as expiry checks apply on every read. No claim of deletion from infrastructure backups. Existing party Nearby Interaction remains separate and mutually opted in; directed friend location alone does not enable nearby token exchange.

## Party preview

Existing `POST /api/meetups` adds `preview` with an intended recipient's `inviteId` or private 32-hex `inviteToken` (Worker hashes token, never projects it). Returns `id,name,expiresAt,inviteId,members,serverNow`; expiresAt bounds invitation and party. Members are existing accepted friends of the recipient, plus appropriate self identity, never unrelated members or location/sharing. Preview has no membership mutation or auto-join. Invite must be unexpired, unused and addressed to actor, with current friendship and eligible signed-in identities. Explicit acceptance uses existing `join` after preview; join independently rechecks expiry/recipient/friendship and cannot start location sharing. New party creation/targeted invitation APIs remain compatible. No publicly redeemable link.

Review this migration, exact source, retention/disclosures, physical app behavior and separate live deployment approval before live use. Local fixtures use fictional data only.

## Direct Find Nearby

This separate, opt-in exchange is not the existing Party Nearby exchange. A People member includes a nullable `nearbyRevision`: the pair epoch of the new server, absent/null if unsupported. Both friends must already have independently started their directed shares to each other, with both current foreground leases and both coarse samples fresh. Each then independently explicitly opts into Nearby with a native discovery token. Never create tokens or send a start automatically merely because a friend appears on the map.

- `nearby_start` with `targetId, revision, nearbyRevision, token`: requires current own directed grant revision and pair epoch; token is bounded valid base64. An identical repeat is safe; changing token requires stopping and refreshing.
- `nearby_state` with `targetId, revision, nearbyRevision`: requires caller's current explicit start, returns only the other token if they also independently started.
- `nearby_stop` with `targetId`: clears both tokens, rotates pair epoch, returns `{stopped:true}`.

Start/state response is `{token, serverNow, expiresAt}`. A null token and expiry mean waiting for the peer, never successful precision ranging. Non-null expiry is bounded by both current samples, both location leases, both grants, and both ≤35-second nearby token leases; client must cap monotonic lifetime using elapsed round trip and clear immediately on loss, stale result, background, account change, stop or revoked permission. Token exchange alone cannot prove actual distance/direction; only live native callbacks can do that. No simulator precision claim. Stopping either direct share, stop-all, sample continuity lapse, token expiry, unfriend/block, or account deletion invalidates pair eligibility; stale revisions cannot restart it without explicit user action. Account/edge removal cascades pair data. Tokens are never included in generic People/Friends/Party output, never cached/pushed, and are separate from existing party tokens. Cleanup removes expired residuals. A physical two-device consent/peer-match/stop test is mandatory before broad release.

## Hourly privacy cleanup verification

The existing hourly Worker schedule always runs all five privacy cleanup jobs, even
during feature maintenance, independently of the festival monitor jobs. It
writes a single private operational outcome marker to the existing KV namespace
under `privacy-cleanup:v1:<scheduled UTC-hour epoch milliseconds>` after all
five jobs settle. Its only fields are scheduled/completed UTC timestamps and
the fixed job names `parties`, `people`, `friend_receipts`, `account_media`, `attendance` with
`success`/`failure` values. It expires after 48 hours (24 baseline writes a
day); no new resource or user information is stored. The public festival feed
and discovery journal use separate fixed keys, and no public endpoint reads
these markers.

A marker failure, missing marker, or unsuccessful job is not a successful
cleanup proof. The schedule returns a sanitized failure without logging the
upstream exception. Verify the exact expected hour via authorized KV access
after allowing for eventual consistency. Independent jobs still run even if
one job or the marker write fails. Logical lease/expiry authorization is
unchanged and immediately denies stale data; the marker only establishes the
operational cleanup result, not deletion from infrastructure backups.
