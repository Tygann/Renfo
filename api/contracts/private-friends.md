# Private Friends (first stage)

Friends are independent of location. An accepted friendship grants no access to GPS, check-in records, map position, tracking or Nearby Interaction. No account email, auth metadata, role or other profile fields are exposed. A signed-in nonanonymous user can look up an exact case-insensitive Renfo username (not email), then request a friendship. A reverse request does not automatically accept. Only the recipient can explicitly accept. Cancel/decline/remove/block/unblock are separate operations. Block immediately deletes the edge and makes both-direction lookup/request indistinguishable from an unavailable person. Unblock does not recreate the friendship.

`POST /api/friends` body `{"op":"list"}`; `lookup` accepts `username`; `request` takes exact `username`, the `targetId` returned by that lookup, and a caller-generated unique `requestId` (a renamed/reassigned username cannot silently target someone else). `block` takes the target ID and request ID for an existing relationship, or the exact looked-up username plus target ID for a new person; guessed unrelated target IDs cannot reveal usernames. Email-like renamed usernames display as “Renfo member,” never an email address. `accept`/`decline`/`cancel`/`remove`/`unblock` take `targetId` + `requestId`. The Worker verifies the bearer token with Supabase Auth, never accepts an actor supplied by the client, and explicitly projects only a UUID, existing username, relationship status and existing public avatar URL. No list/search response is cached. App-level error bodies contain no upstream SQL or sensitive details. Native/web clients clear the view at account transitions, use one busy action and reuse the same receipt on an interrupted retry. A successful mutation returns the current server-confirmed relationship lists. No background polling is needed in this stage.

The migration creates a private schema with RLS on all tables and no grants to `anon`/`authenticated`. The fixed-operation, security-invoker RPC is callable only by service_role, not anonymous/authenticated Data API or Realtime subscribers. It uses ordered pair locks for mutual updates and actor locks for rate limits/idempotent receipts. Exact lookup and new relationship actions are bounded at 20/15 minutes/actor; removing/revoking known relationships remains possible. Friendship/request list max 100/member and unknown-person block additions capped at 500 (blocking a known relationship remains available); a 24h operation receipt prevents replay re-creating a revoked relationship. Existing hourly Worker schedule purges expired receipts/rate counters. Deleting auth accounts cascades relationship records including receipt target IDs; combined meetup fixture verifies a restricted auth deletion role needs no direct private-table access. No new paid services or background location permissions.

Before production: verify migration against actual role/table grants in a safe environment, run advisor/security review, approve additive schema apply separately, and coordinate Worker/client deployment. The local PGlite tests exercise actual SQL with synthetic auth/profile rows and anon/authenticated/service_role grants, without contacting the real database. Native UI tests use explicit fake transport. This stage is not a meetup or live location release. Subsequent meetups must recheck mutually accepted friendship/block state every invite and each location/token read/write, use separate opt-in consent and foreground leases, and never infer sharing from friendship alone.

## General authenticated availability

Friends are available to ordinary signed-in, nonanonymous accounts without enrollment or account expiry. Existing friendship relationships persist until explicitly removed/blocked or an account is deleted. A person's exact username is discoverable by a signed-in account subject to the existing rate limits and block checks; no broad directory, automatic friendship, implicit sharing, or additional user profile fields are exposed.

The Worker verifies the access token for every operation and defaults to ordinary authenticated availability. `RENFO_FRIENDS_ENABLED=false` is an emergency server-only maintenance switch, not an account eligibility rule. It disables Friends, People and Parties without deleting relationships; scheduled privacy cleanup remains active. The former pilot flag is not consulted by the new Worker. The authenticated `availability` command retains its compatible boolean response and optional People capability; unsupported/missing capability still fails closed.

Deploy database migrations in chronological order and apply the general-availability migration in a controlled transaction only after reviewing actual grants and data. Historical pilot migrations remain immutable. Verify exact new Worker, service-only grants, no direct client table access, no previously revoked relationships or expired locations restored, and existing clients' capability behavior. Stop/rollback with the maintenance switch first if necessary; never roll back by deleting relationships or broad user records. Keep privacy cleanup running for existing bounded location data. No new services are required.

Treat three-decimal coordinates as potentially precise location for Apple privacy disclosures; review public policy, linked account/functionality and social graph disclosures before public release. No advertising tracking, background location or permanent location history. Physical two-device Nearby Interaction testing remains required to verify actual hardware behavior.

## Optional username discovery

`POST /api/friends` operation `search` accepts a nonblank trimmed username of 1 to
100 characters. Matching is case-insensitive and literal (percent
and underscore are not wildcard operators). It returns at most ten
`candidates`, each with the same private-safe identity/status/avatar projection
as exact lookup, ordered with exact matches first. Other accounts appear in a
partial result only if they explicitly enabled discoverability. A matching
full username may still be found if that account did not opt in; legacy
`lookup` remains supported. Self, anonymous identities, email-like usernames
and blocks in either direction are excluded. Search and exact lookup share
the existing server-enforced 20 attempts per actor per 15 minutes; clients
debounce typing, cancel stale responses and never request an empty or whitespace-only query.

Authenticated `discoverability` reads only the caller's own preference and
`set_discoverability` accepts an explicit boolean and verifies the committed
value. Default is false, including all accounts already in existence. This
setting never creates a relationship, grants location or starts a nearby
session. It can be revoked at any time without deleting friendships; blocks
and friendship removals remain separately enforced. The setting is stored in
a private RLS-protected table with no client or Realtime grants and cascades
on account deletion. No opt-in is implied by signing in or receiving a request.

## Temporary personal friend links

A signed-in person can explicitly generate one personal, ten-minute QR link.
The client creates a random 128-bit token and shares the canonical fragment
`https://web.renfo.app/#friend=<32 hexadecimal characters>`. The authenticated
Worker accepts `issue_link`, `preview_link`, `request_link` and `revoke_link` on
the same endpoint. The token is never sent in a URL to the API; only SHA-256 is
stored privately. A second link or explicit revocation invalidates the previous
one; rename, account deletion, expiry, and either-direction blocking prevent
resolution. Issual and lookup share the existing bounded quotas. A short-lived
issuance journal prevents delayed retries from resurrecting revoked tokens.
The hourly cleanup purges expired links and issuance journals.

A preview returns only the same identity/status/avatar projection as username
lookup plus a server-confirmed expiry. Preview never sends a friend request.
The recipient must explicitly send `request_link` with the same token,
previewed target ID, and unique request ID. The database rechecks the token,
expiry, identity, and ordinary friendship authorization while locked before
creating the usual pending relationship. An interrupted retry returns the
existing receipt's current relationship state and never replays a revoked
friendship. The original recipient must still accept. No profile discovery
opt-in changes, location, membership or other private fields are implied.

iOS uses the existing native QR scanner (explicit permission only) or paste;
web provides an opaque shareable link and explicit preview. Clients clear
their preview/link on owner switch, expiry and background; no disk cache.
Web strips incoming fragments before navigation. Physical camera and
canonical link behavior require real-device verification at rollout. Apply
the new migration only after existing Friends/Guilds ledger is reconciled,
then matching Worker; preview clients fail closed if unavailable. No new
service or recurring payment is required.
