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

[Private Friends](contracts/private-friends.md) documents the authenticated friendship lifecycle, private schema, retry, abuse and deployment boundaries. No location access is granted by a friendship.

[Private Meetups and Nearby Interaction](contracts/private-meetups.md) defines separate mutual consent, targeted expiring invite, foreground coarse-sharing and native peer-ranging privacy boundaries. This is source-only pending migration, hosted and physical review.
