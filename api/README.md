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

### Optional Faire Profiles
Authenticated POST /api/social-profile stores optional persona, interests, home faire and up to ten favorites separately from ordinary identity. Sharing is initially off and limited to mutually accepted, unblocked friends. Owners can stop sharing without validating or discarding saved details. Optional historic badges disclose only festival name and attendance year, delayed by seven days; no check-in time, distance or live location is exposed. Saves require a revision and stable request receipt. Reports snapshot only the shared persona/interests; authenticated moderators can dismiss or remove the reported revision, without changing later edits. Account deletion cascades profiles and reports. No profile data is persisted by clients, publicly indexed, or broadcast. Apply the additive migration before the Worker.

Guild members can opt in per guild to announcement notifications using POST /api/guild-announcements. The preference defaults off and is scoped to the current membership, with revision-safe enabling and an unconditional idempotent opt-out. Leaving or deleting the account deletes that preference. A rejoin never restores it. Pins and content permissions remain unchanged; the shared notification delivery service must recheck the preference, membership and blocks before sending generic device alerts.

Guild Feed photos use the existing private submission R2 binding under the isolated guild-feed/photos/v1 prefix; no public image URL or new paid service. The server re-decodes supplied JPEG/PNG/WebP using the existing Images binding, strips metadata from the resulting WebP, caps 5 MiB input, 2 MiB output and 1600-pixel sides, and reserves a stable random private object token before writing. Each captioned post supports one photo, attached atomically by the original feed receipt. Authenticated reads require current membership, active uploader and block checks; moderators may check a reported photo only while its report remains pending. Private image URLs are no-store and clients use transient in-memory display. Membership, post or account deletion removes authorization immediately and queues eventual object deletion; abandoned reservations expire after one hour and the existing scheduled cleanup acknowledges only deleted object tokens. Conservative production limits are 20 new uploads/member/day, 500 new upload reservations/month and 512 MiB for this namespace, including pending/queued objects. These limits keep this feature bounded within existing included capacity; verify account-level remaining R2/Images allowance before deploying. Do not expose the private bucket publicly. Apply reaction and photo migrations before the Worker.
