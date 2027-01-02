# Renfo API

`api/` owns the backend side of Renfo.

## What lives here

- Cloudflare Worker routes and runtime behavior
- backend/business logic
- Supabase migrations and schema workflow history
- backend operational scripts
- backend unit tests

## Key files

- `worker.js`
- `routes/router.js`
- `routes/public.js`
- `routes/submissions.js`
- `routes/admin.js`
- `domain/`
- `lib/`
- `contracts/`
- `supabase/migrations/`
- `scripts/`
- `test/unit/`
- `wrangler.jsonc`

## Commands

```bash
cd api
npm ci
npm run check
npm run migrate:festival-assets -- --help
```

## Notes

- [Festival schedules and moderation](contracts/festival-schedules.md) documents
  migrations 017–020, the versioned schedule API, and the recovery procedure.

- Treat `/api/*` behavior here as the contract used by both `web/` and `ios/`.
- Keep the route/auth summary in `contracts/` aligned with implementation changes.
- Put migrations here, not in `web/` or `ios/`.
- Keep API runtime and migration runbooks in `docs/operations/`.

## Runtime and operations

- [../docs/operations/api-runtime.md](../docs/operations/api-runtime.md)
- [../docs/operations/supabase-workflows.md](../docs/operations/supabase-workflows.md)
- [../docs/operations/festival-assets.md](../docs/operations/festival-assets.md)

Migration `20260927_022_schedule_icons.sql` adds optional curated opening icons to the existing reviewed schedule contract. Omitted icon fields preserve existing selections for older clients.

Profile avatars: POST /api/profile/avatar accepts multipart field avatar (JPEG/PNG/WebP, max 5 MB); DELETE removes the signed-in user's avatar. GET /api/profile includes avatar_url when R2 is bound. GET /api/avatars/{user UUID} serves the public 256px WebP with no-store so replacement/removal takes effect immediately. Originals are discarded. Objects use profile-avatars/{user UUID}.webp in the existing renfo-assets bucket. Deploy the IMAGES binding in wrangler.jsonc and enable Cloudflare Images transformations for the account. Existing web and iOS profile fields remain compatible; iOS may opt into avatar_url later.

## Unattended monitor job storage

The `unattended_festival_monitor_runs` migration defines service-only run and job
storage. It freezes selected published festivals and scopes, leases one job at
a time to each worker, and rejects results from expired or superseded leases.
A run closes when all its jobs have completed or reached a blocked outcome.
The reviewer-only `GET /api/admin/monitoring/progress` endpoint returns aggregate
counts for the latest run.

New festival submissions can include a `scheduleProposal` with season,
opening days, and evidence. Its approval creates the listing and publishes
the schedule in one transaction. Apply the new-festival schedule migration
before deploying the Worker that reads these proposals.

Production scheduling is paused. In **Review Submissions**, a reviewer can use
**Run next source check** to process one due job and save its result. This
command does not generate proposals. The bundled source list covers
79 schedule-source candidates, eight daily and the remainder weekly. It also
includes one organizer map page and image on a daily cadence. Each interval
starts after the previous result. The
Worker processes one job per invocation. Scheduled source checks require a
cron and `RENFO_SOURCE_MONITOR_ENABLED=true`. Apply both monitor migrations
before enabling the runner and measure hosted CPU before expanding coverage.
Production uses `RENFO_MONITOR_SOURCES=bundled` to load
`domain/monitor-sources.json`. For a bounded pilot, use a JSON array with
`festivalId`, `scope`, `url`, and `intervalHours` to override the bundled list.
Each festival and scope can have multiple sources. The runner records byte-level changes
and retry outcomes. A changed fingerprint is a research lead and does not
publish or submit a festival change.

[Private Friends](contracts/private-friends.md) documents the authenticated friendship lifecycle, private schema, retry, abuse and deployment boundaries. No location access is granted by a friendship. Temporary personal friend links use the same authenticated preview and pending request flow, with expiry and revocation.

[Private Meetups and Nearby Interaction](contracts/private-meetups.md) defines separate mutual consent, targeted expiring invite, foreground coarse-sharing and native peer-ranging privacy boundaries. This is source-only pending migration, hosted and physical review.

### Guilds (private)
The authenticated POST /api/guilds command manages persistent guilds across
festivals, without membership-derived location sharing or a public directory.
Guilds are invite-only. Accepted friends receive private invitations; any
signed-in nonanonymous user can explicitly preview and accept an expiring,
single-use code. Only the hash of the code is stored; membership is not created
by preview. Owner/admin/member permissions are enforced in the service-only
security-invoker RPC; an owner transfers or explicitly relinquishes ownership before leaving. Auth account
deletion cascades membership and makes a surviving ownerless guild claimable
by an admin (or any member if no admins). Empty orphan guilds are deleted.
Existing account blocks hide blocked identities and prevent new directed
invites/acceptance. Invitations are revoked when the issuer loses their
management role; preview and acceptance recheck authority. Guild text is
filtered by the shared community moderation policy and reports use the existing
support response workflow. Moderators see only flagged report-time text, even
if the item changes or disappears. The existing cleanup clears reviewed report
text after 30 days, while pending evidence remains available. The private feed
adds text posts and comments, and guilds can create events linked to a faire.
No open chat or attachments are introduced.

Guild lists page 20 at a time, and member lists page 50 at a time, with
explicit continuation flags. There is no fixed cap on guilds joined or guild
membership. Anti-abuse protections include five guild creations per day,
30 commands per 15 minutes, 20 pending incoming invites per account, 100
pending directed invites per guild and ten active single-use links. Writes
carry idempotency IDs and are scoped by actor and guild locks. Expired receipts, quotas, invitations and links are cleaned by
the existing hourly privacy-maintenance RPC, not a new scheduled Worker or
polling stream. An independent real PostgreSQL concurrency proof is available
as `python3 api/scripts/verify-guild-concurrency.py --bin-dir /path/to/postgresql/bin`;
it creates and removes an isolated synthetic loopback database and never uses
a project connection. The feature adds a small number of indexed PostgreSQL rows and
one existing Worker endpoint on the current free infrastructure. No media
bucket, realtime channel, or paid service is required.

The authenticated POST /api/guild-feed command provides paged member-only
posts and comments. Signed-in members can write and edit their own posts and
comments; owners/admins can pin announcements and remove abuse. The membership
and both directions of account blocks are rechecked at the RPC boundary.
The feed and comments use indexed 20-row keyset pages, stable item UUIDs,
revision checks for edits, and digest-only short-lived command receipts.
The existing private report queue can review and remove reported posts/comments.
Members can add, change or remove one fixed reaction per post. Only current,
active and unblocked members contribute to visible aggregate counts; no reactor
roster is exposed. Leaving a guild or deleting a post/account removes its reactions.
The reaction mutation uses the existing quota and digest-only receipt rules.
Deploy the additive reaction migration before the Worker; existing clients ignore
the new optional summary. No private response is cached or persisted in the browser,
and no streaming or periodic polling is required.

The authenticated POST /api/guild-events command links a guild event to a
published faire, a start/end instant, the selected IANA timezone, and a
meeting spot. Events appear in the member-only feed, with separate upcoming
event pages and one changeable RSVP per member (Going, Maybe or Not Going).
Members must remain authorized; counts exclude blocked or removed members.
Hosts and owners/admins may edit or cancel their events; cancellation remains
visible, and an active event may update its meeting spot without changing its
past start. Event reports cover both title and meeting spot, and the existing
moderation queue can remove the reported event. Dates are explicit instants
so overnight events and different faire timezones remain accurate.
No live notification subscription, public attendance roster, or paid service
is required.

### Guild identity and primary badge

Identity-capable clients create a guild with a display name plus a globally unique
3–6 ASCII-character tag (letter first, uppercase canonical) and one curated crest
(`oak`, `crown`, `stag`, `rose`, `moon`, `sun`). Older clients may still create
unclaimed guilds; the additive migration assigns no tag or visibility to existing
guilds. No public directory or new storage is introduced. The owner may claim a
legacy tag or edit a crest; tag changes release the old tag immediately, have a
24-hour cooldown, and do not change IDs, codes, membership or location consent.

The authenticated Guild endpoint supports `tag_availability`, `set_identity`
(with expected current tag and confirmation on clients), `set_primary` (null or
omitted guild ID clears primary), `set_badge_visibility` (explicit current guild
ID for opt-in), and `own_badge`. Availability is a bounded boolean, never owner
or guild data. Primary selection and badge visibility are different actions;
switching primary turns visibility off. Membership removal cascades the choice.
A badge is projected only into accepted Friends list/details or one's own profile,
not username search, map/People, invitations or public profile tables. The
database independently checks both block directions, active accounts, current
membership and consent. Lost acknowledgements reuse the same request ID; stale
owner or stale primary consent returns a refresh-required response. Existing
Guilds, Feed, Events and Friends behavior is otherwise unchanged.

Accepted friends can flag an actually displayed badge through the existing
private report queue, without a guild ID. The report command independently
rechecks the exact observed tag, current opted-in membership, accepted Friend
edge and both block directions, and deduplicates by the immutable identity
epoch. Moderators can clear only the current reported tag and its visibility;
a newer corrected tag, guild name/content, and membership are unaffected by a
badge-only report. Ordinary guild reports include the tag snapshot. Reviewed
tag evidence follows the same 30-day retention as other reported text.

### Independent Guild emblems

The existing `crest` is the semantic symbol ID, not a color or shape. New
clients use `create_with_emblem` and `set_identity_with_emblem` on the same
authenticated `POST /api/guilds` endpoint. These require the same fields as
`create` and `set_identity` (including an exact `expectedTag` on edit, `null`
for an unclaimed tag), plus **both** `emblemColor` and `emblemShape`. Use the
same request ID for an interrupted retry. The Worker maps new operations to
canonical legacy command names internally, and the distinct service-only
emblem RPC prevents a missing migration from falsely acknowledging a write.
An older Worker rejects the new aliases instead of silently ignoring the pair.
Ordinary existing operations omit both new fields; mixed operations or partial
pairs are rejected. Legacy create and crest-only edits preserve their behavior.

| Wire field | Exact allowlisted IDs |
| --- | --- |
| `crest` | `oak`, `crown`, `stag`, `rose`, `moon`, `sun` |
| `emblemShape` | `shield`, `circle`, `hexagon` |
| `emblemColor` | `forest`, `gold`, `russet`, `crimson`, `indigo`, `amber`, `ocean`, `slate` |

The shared renderer uses the following fixed palette, white foreground symbols,
and a shape whose symbol stays centered and legible at small badge sizes. Color
is never the only selection cue; supply accessible names and a selection mark.
Every symbol works with every color and shape. Clients should show a live mark
preview beside the tag. No arbitrary artwork, URLs, CSS, or color values enter
the API or database.

| Color ID | Fill | Legacy symbol fallback |
| --- | --- | --- |
| `forest` | `#255B39` | `oak` |
| `gold` | `#75520B` | `crown` |
| `russet` | `#754530` | `stag` |
| `crimson` | `#8C2F46` | `rose` |
| `indigo` | `#3C427D` | `moon` |
| `amber` | `#805116` | `sun` |
| `ocean` | `#155B70` | — |
| `slate` | `#4B5563` | — |

The additive migration leaves existing Guild IDs, tag epochs, membership, and
visibility unchanged. Both stored overrides are initially `NULL`; that means
use the legacy symbol's color and `shield`. When present, the pair is explicit
and independent of subsequent symbol changes, including edits by an older
client. Only the current owner can change an emblem; a symbol/color/shape-only
edit retains the tag epoch and does not incur the 24-hour tag rename cooldown.
No existing valid invitation code or consent is changed. The existing receipt
and ownership locks cover the complete request, including the pair.

Claimed Guilds in member-authorized list/detail, one's own visible badge, and
accepted-friend visible `guildBadge` return effective `crest`, `emblemColor`,
`emblemShape` with their existing tag. Clients decoding an older server's
missing pair derive the legacy color/shape locally; unclaimed Guilds retain the
neutral unclaimed mark. Malformed or partial returned values fail closed.
There is no additional profile, membership, invitation, public directory,
People/location, moderation, storage, or notification surface. Badge reports
continue to moderate only the exact reported tag epoch; the emblem is finite
curated visual metadata and cannot contain arbitrary content.

### Atomic Edit Guild details

New clients use one explicit `edit_guild_details` operation on authenticated
`POST /api/guilds`, not two sequential `edit`/`set_identity_with_emblem` saves.
The request requires `requestId`, `guildId`, `name`, `description`,
`expectedName`, and `expectedDescription`. The expected strings are exact
values from the editor's original readback; proposed strings are trimmed and
retain existing limits (name 1–80, description 0–500, no control characters,
community content validation). Description is required even when empty. The
new command has an 8192-byte hard cap to fit both Unicode metadata snapshots;
all previous commands retain the exact 2048-byte acceptance limit.

Omit `identity` for metadata-only changes, including an owner or admin editing
an unclaimed guild. Only the current owner can include the optional nested
identity object. It contains proposed `tag`, `crest`, `emblemColor` and
`emblemShape`, using the existing allowlists and tag rules. It also requires
`expectedTag` (exact uppercase tag, or JSON `null` if unclaimed). For a claimed
tag include the exact original effective `expectedCrest`,
`expectedEmblemColor`, `expectedEmblemShape`; for an unclaimed tag omit all
three expected visual fields. Unknown/mixed fields or incomplete snapshots
are rejected. Clients confirm tag changes before sending the single save.

An additive service-only `renfo_guild_edit_details` RPC validates the whole
submission, locks actor/guild/tag in the existing order, verifies permission
and the exact metadata/identity snapshots, and updates the row once. One
shared quota and digest-only 24-hour receipt apply; exact interrupted retry
returns the same acknowledgement, changed request-ID reuse or stale snapshots
return refresh-required, and domain errors never leave a partial edit. Tag
renames retain global uniqueness and 24-hour cooldown. A metadata or tag-only
edit preserves legacy visual fallback storage. Membership, primary selection,
badge visibility, invitations, reports, and public discovery are unchanged.

The response remains `{ "ok": true, "guildId": "…" }`; clients refresh the
existing authorized detail/list after confirmed success. Older clients retain
the old RPCs and operations. An older Worker rejects the explicit new operation
and a new Worker on an older database fails closed because the new RPC is absent;
there is no fallback to two separate saves.

#### Private Guild member titles

The existing authenticated `POST /api/guilds` detail response optionally includes
`title` on each authorized, unblocked `members` entry. Untitled members and
older responses omit it. Guild list, directory, invitations, badges, profile,
Feed and Events payloads are unchanged.

An active Guild owner (not an admin or ordinary member) may set or clear a
title on a current, visible member including themself:
`{op:"set_member_title",guildId,requestId,targetId,title,expectedTitle}`.
`title` and the confirmed `expectedTitle` snapshot are strings or null;
title is trimmed, blank clears, and at most 24 Unicode scalar values are
accepted. Control/format characters and disallowed community content are
rejected. Titles are cosmetic only, never permission roles or identity tags.
The response is `{ok:true,guildId}`; refresh authorized detail to read it.
An exact receipt retry is idempotent and a changed payload or stale snapshot
returns 409. Revoked ownership or membership fails closed. Existing 30-command
quota and 24-hour receipt lifetime apply. Membership removal deletes its title.
Apply the additive private migration before deploying the new Worker; old
clients can ignore the optional title and old Worker rejects the new command.


### Account deletion

New clients use `POST /api/account/delete` with the current user's Bearer token
and JSON `{"confirm":true}`. The client must pin its confirmed owner and
session; there is deliberately no target account ID. The Worker calls the new
`renfo_account_delete()` RPC using that same user token, not the service key
and never a fallback to the legacy RPC. The RPC checks the current auth row
and its unexpired, matching session under lock before deleting. The old native
`delete_user()` void RPC remains as an authenticated-only compatibility
wrapper; deploy the migration before the Worker.

A successful response is `{"ok":true,"cleanupPending":true|false,
"appleRevocationRequired":true|false}`. This means the database transaction
committed. An interrupted request or failed auth cannot be reported as
confirmed deletion. Local sign-out can separately fail after successful account
removal; clients must clear the deleted owner's private state. Existing Apple
identity tokens cannot be programmatically revoked without an Apple
authorization code or provider refresh/access token and a correctly scoped
key. For these accounts, show Apple's manual revocation guidance after
confirmed deletion rather than block deletion or claim automatic revocation.

Account-owned data cascades where appropriate. Approved normalized festival
schedule metadata and unrelated community members/content remain; personal
review/submission notes are removed and actor attribution is anonymized.
Removing an owner unlists their remaining community and preserves the
existing ownership-claim rules. An empty affected community is removed.

The service-only media cleanup journal stores trusted typed actor/submission
UUIDs, not arbitrary keys. The Worker drains a bounded batch on confirmed
deletion and on the existing hourly privacy cron. Each exact private submission
prefix is paged; completed first sweeps are rechecked after 15 minutes to
catch interrupted uploads. Failures and partial lists are retained for retry;
confirmed completed entries are removed. Published festival assets and other
users' media are never selected. Existing public avatar API verifies that its
profile still exists and fails closed while cleanup is pending.

The synthetic SQL regression runs in CI; repeat against independent real
PostgreSQL with `python scripts/verify-account-deletion.py --bin-dir <local-pg-bin>`.
Use only its temporary loopback fixture database, never a live account.

### Optional Faire Profiles
Authenticated POST /api/social-profile stores optional persona, interests, home faire and up to ten favorites separately from ordinary identity. Sharing is initially off and limited to mutually accepted, unblocked friends. Owners can stop sharing without validating or discarding saved details. Optional historic badges disclose only festival name and attendance year, delayed by seven days; no check-in time, distance or live location is exposed. Saves require a revision and stable request receipt. Reports snapshot only the shared persona/interests; authenticated moderators can dismiss or remove the reported revision, without changing later edits. Account deletion cascades profiles and reports. No profile data is persisted by clients, publicly indexed, or broadcast. Apply the additive migration before the Worker.

### Optional Guild announcement preferences

Guild members can opt in per guild to announcement notifications using POST /api/guild-announcements. The preference defaults off and is scoped to the current membership, with revision-safe enabling and an unconditional idempotent opt-out. Leaving or deleting the account deletes that preference. A rejoin never restores it. Pins and content permissions remain unchanged; the shared notification delivery service must recheck the preference, membership and blocks before sending generic device alerts.

This stage records the opt-in only. Device delivery requires separately verified APNs infrastructure; no notifications are sent by this preference endpoint.

### Private Guild Feed photos

Guild Feed photos use the existing private submission R2 binding under the isolated guild-feed/photos/v1 prefix; no public image URL or new paid service. The server re-decodes supplied JPEG/PNG/WebP using the existing Images binding, strips metadata from the resulting WebP, caps 5 MiB input, 2 MiB output and 1600-pixel sides, and reserves a stable random private object token before writing. Each captioned post supports one photo, attached atomically by the original feed receipt. Authenticated reads require current membership, active uploader and block checks; moderators may check a reported photo only while its report remains pending. Private image URLs are no-store and clients use transient in-memory display. Membership, post or account deletion removes authorization immediately and queues eventual object deletion; abandoned reservations expire after one hour and the existing scheduled cleanup acknowledges only deleted object tokens. Conservative production limits are 20 new uploads/member/day, 500 new upload reservations/month and 512 MiB for this namespace, including pending/queued objects. These limits keep this feature bounded within existing included capacity; verify account-level remaining R2/Images allowance before deploying. Do not expose the private bucket publicly. Apply reaction and photo migrations before the Worker.
