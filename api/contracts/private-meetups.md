# Private meetups and Nearby Interaction (staged source)

## Authorization / privacy

Meetups extend **accepted mutual Friends**, not public profiles or check-in/badge history. An authenticated nonanonymous owner can create a four-hour meetup (max three owned / eight total membership, max eight participants) and invite a selected accepted friend. A one-time random 128-bit invite token is stored only as SHA-256, is bound to that friend, and expires in ten minutes. A same-account pending invitation may also be explicitly accepted without a link. The fragment `https://web.renfo.app/#meetup=...` avoids leaking a bearer token into the request URL; accepting still requires the intended signed-in account. No auto-join or auto-friending. The native app supports paste, share link and local QR; link opens web rather than changing universal-link or auth callback behavior. Reissued/retired digests cannot resurrect revoked invites; issuance/redeem attempts are bounded. Removing or blocking an accepted Friend revokes owner/member access and related peer tokens; group removal invalidates old invite, and group expiry deletes memberships, latest samples and tokens. Unfriend/block between two non-owner members suppresses both-direction peer data/token access. Membership and invitation lists return only necessary names and IDs; known friends' existing public avatar URL may appear. No email, roles, auth metadata, raw auth token, check-in location or public location history.

A friendship or membership grants **no location access on its own**. Both users must separately opt in, present a valid rotating consent revision and submit a fresh sample before either receives the other's location. Clients ask location permission only after explicit share action with coarse accuracy requested and round coordinates to three decimal degrees before network submission (~100 m grid, not a guaranteed precision/accuracy radius). The API rejects more precise coordinates, unbounded payload, stale sample age and spoofed actor; SQL rounds defensively and stores *one latest* coordinate with max 20s sample lifetime, 35s consent lease, no route/history table. Each request checks current group/owner/member/accepted friendship/block/lease/sample; the SQL group lock serializes revisions, and accepted-edge row locks serialize authorization with friendship deletion. Duplicate sample writes within two seconds do not extend the lease. On stop/leave/revoke, immediately invalidate authorization, remove coordinates and matching peer tokens. A network interruption cannot recall already delivered pixels; both clients clear the local view immediately when backgrounded/offline/explicitly stopped and independently expire markers by max server lease using a monotonic clock. No offline queue, Realtime subscriptions, browser storage, private DOM sampling or background location. Expired sample is never readable; group reads purge stale values and existing hourly Worker cron deletes expired residual rows, invites, groups and tokens. Infrastructure backups/DB WAL retention must be reviewed before production; no strict deletion from backups is claimed.

Nearby finding is iOS foreground only, one selected peer, explicit opt in by both while both fresh coarse samples remain valid. Server capability is an independently rotating pair revision and short-lived token for each selected friend; token is delivered only when both tokens and all consent checks are currently valid. Stop rotates pair revisions, invalidates both tokens, and prevents delayed starts. Native uses `NISession.deviceCapabilities`, secure `NIDiscoveryToken` archive/decoding of only that peer, `NINearbyPeerConfiguration`, real `NINearbyObject` callbacks and a lease watchdog independent of polling. Distance and direction are never sent to the server. UI displays distance only from real callback, no arrow when direction nil or landscape (portrait directional proof pending), no fake fallback from GPS. Background/suspension, denial, unavailable/out-of-range, lost network and peer withdrawal invalidate local session; user must explicitly restart. A real two-compatible-device test is mandatory; simulator reports unsupported, never claims ranging.

## API

Authenticated POST `/api/meetups`: `list`; `create` (groupId UUID + name); `invite` (groupId, targetId friend UUID, random inviteToken hex); `join` (intended recipient's inviteId or inviteToken); `state`; `start` (current revision); `location` (current revision, coarse latitude/longitude, ageMs); `stop`; `remove` (owner, meetup-scoped peerId); `leave`/`close`; `nearby_start` (groupId, peerId, current revision + nearbyRevision, secure archived peer token); `nearby_state`; `nearby_stop`. Every response no-store and allowlisted; only nearby start/state can return someone else's discovery token. Existing auth service is reused; no credentials or config changes.

## Before deployment / physical proof

The migration is additive, private-schema RLS enabled, no anon/authenticated grants, invoker RPC restricted to service_role. No Realtime publication. Current fixtures execute actual SQL using fictional local PGlite roles/auth rows and mocked Worker boundaries; verify actual project grant/advisor/security behavior in a separate safe environment before migration apply. Do not enable live unless user authorizes migrations and API deployment; deploy schema before new Worker/clients. Verify real regular and Duo layout, no native permission prompt until relevant active feature, denied/reduced-location and no direction, two compatible physical iPhones consenting to the same intended peer, token mismatch/revocation and background behavior, outdoors and crowded setting, accessible labels and haptics. No production test check-ins or real location disclosure merely to validate implementation. No app store release implied.

Capacity: foreground map sharing uses one coarse write plus authorized peer snapshot every four seconds after the preceding operation completes (no separate Realtime session); eight continuously foreground participants would make at most roughly 120 Worker requests/minute excluding nearby token exchange. Native precision data is device-local; consent polling adds a small bounded active-session load only. This uses existing services, not a new subscription, but actual traffic/plan limits should be monitored before broader availability.

## Shared rendezvous and self-reported arrival

Separate from live location, an owner can explicitly choose a stationary
meeting spot (label and a manually selected map coordinate, maximum five
decimal places) for the current party. No device location permission or
location sample is requested, stored or inferred by this feature. The map
picker may use an already available local camera center, but only a user-selected
map point is sent. Accepted, unblocked current members can view the point.
Only a member may mark their **own** arrival or undo it; this is a statement
they make, not verified presence or geofencing. The roster projection uses
the existing mutual accepted-friend and active owner-member gates; revoked
or expired membership cannot access the point or statuses. Changing or
clearing the point resets all arrival statuses.

Authenticated `POST /api/meetups` commands `coordination`, `set_rendezvous`,
`clear_rendezvous`, and `set_arrival` use a separate restricted invoker RPC
and the existing party actor/group locks. Writes require the current meeting
revision, and arrival additionally requires the caller's own arrival
revision. A retry of an already committed desired state is idempotent; a
delayed contrary write cannot overwrite a newer point or arrival. The result
is only the necessary point and visible members' names, scoped IDs, and
self-reported statuses; no raw coordinates of people, tokens, history or
extra account fields. Existing group/member columns expire and cascade with
the original four-hour party and existing cleanup. No new realtime
publication, service or paid dependency.

Clients keep this snapshot only in the visible party and refresh every 15
seconds while foregrounded, independently of the live location sampling
loop. A timed lease (at most 30 seconds from a successful response) and
offline/background/account changes clear unavailable data. A user sees an
explicit retry on uncertain writes and no automatic sharing. Native map
picker, real camera permissions and physical device/MapKit checks are
required before public release; browser uses the existing MapKit SDK and
falls back to manually entered meeting coordinates when unavailable.
