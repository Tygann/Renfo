# Renfo Monorepo

Renfo is organized as a monorepo with a clear client/backend split:

- `api/` owns backend logic, worker routes, Supabase migrations, and backend operational scripts.
- `web/` owns the browser client.
- `ios/` owns the native iOS client.

The intended architecture is that backend behavior lives in `api/`, while `web/` and
`ios/` consume that contract instead of re-implementing backend/data rules locally.

## Quick start

From the repo root you can now use:

```bash
npm install
npm run check
npm run check:api
npm run check:web
```

The Node side of the repo now uses npm workspaces for `api/` and `web/`.

App-specific guides:

- [api/README.md](api/README.md)
- [web/README.md](web/README.md)
- [ios/README.md](ios/README.md)

Architecture docs:

- [docs/architecture/monorepo-boundaries.md](docs/architecture/monorepo-boundaries.md)
- [docs/architecture/change-playbook.md](docs/architecture/change-playbook.md)

API contract docs:

- [api/contracts/README.md](api/contracts/README.md)

## Repo structure

- `api/worker.js`: Cloudflare Worker entrypoint for `/api/*`.
- `api/lib/`: backend helpers for HTTP handling, Supabase access, WeatherKit, submissions, and assets.
- `api/supabase/migrations/`: source of truth for backend schema and workflow migrations.
- `api/scripts/`: backend operational scripts.
- `api/test/`: backend/unit tests for worker helpers and scripts.
- `api/wrangler.jsonc`: worker routes, bindings, and vars.
- `web/index.html`: browser app shell and script includes.
- `web/src/main.js`: main UI orchestration.
- `web/src/features/`: UI helpers split by concern.
- `web/src/lib/`: client-side helpers such as auth, weather fetch orchestration, and map utilities.
- `web/styles/`: layered web styles.
- `web/test/src/`: web unit tests.
- `web/test/e2e/`: Playwright coverage for web flows.
- `ios/Renfo.xcodeproj`: iOS project.
- `.github/workflows/quality.yml`: monorepo CI quality gate.

## Architecture boundaries

- Put backend contracts, worker routes, migrations, review flows, submission logic, and backend asset tooling in `api/`.
- Put browser-only UI, service worker behavior, static assets, and browser tests in `web/`.
- Put SwiftUI views, iOS services, and native app behavior in `ios/`.
- If a behavior must stay identical across clients, centralize the backend rule in `api/` and keep clients thin.
- If a file is only a client-side consumer of `/api/*`, it belongs in `web/` or `ios/`, not `api/`.

## Local development

If you prefer to stay at the repo root, use the root `package.json` orchestration scripts.
If you need app-local workflows, use the app commands below.

### Web

```bash
cd web
npm ci
```

Useful commands:

- `npm run check`
- `npm run check:all`
- `npm run lint`
- `npm run test:run`
- `npm run test:browser`

Recommended preview flow:

1. Start the local static server for `web/`.
2. Ensure the `renfo-dev` Cloudflare tunnel is running.
3. Open `https://dev.renfo.app` so MapKit and WeatherKit behave like production.

### API

```bash
cd api
npm ci
```

Useful commands:

- `npm run check`
- `npm run lint`
- `npm run test:run`
- `npm run migrate:festival-assets -- --help`

Worker route pattern:

- `*.renfo.app/api/*` -> `renfo-api`

### iOS

Open `ios/Renfo.xcodeproj` in Xcode. The iOS app should consume the worker/API contract rather than carrying backend logic of its own.

## Worker vars and bindings

Set in Cloudflare Worker settings for `api/worker.js`:

- `WEATHERKIT_TEAM_ID`
- `WEATHERKIT_SERVICE_ID`
- `WEATHERKIT_KEY_ID`
- `WEATHERKIT_P8`
- `SUPABASE_URL`
- `SUPABASE_API_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY`
- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ZONE_ID`
- `WEATHERKIT_TOKEN_TTL_SECONDS`
- `SUPABASE_FESTIVALS_VIEW`
- `FESTIVALS_CACHE_TTL_SECONDS`
- `ALLOWED_ORIGINS`

Bindings in [api/wrangler.jsonc](api/wrangler.jsonc):

- `FESTIVAL_SNAPSHOT_KV`
- `SUBMISSION_ASSETS_PRIVATE`
- `FESTIVAL_ASSETS_PUBLIC`

## Festival API setup

This setup keeps Supabase as the source of truth while exposing a sanitized public read model through the Cloudflare Worker.

1. Create the public feed view in Supabase.
   - Run [api/supabase/migrations/20260305_001_public_festivals_feed.sql](api/supabase/migrations/20260305_001_public_festivals_feed.sql).
   - Also run [api/supabase/migrations/20260317_013_stable_festival_slug_support.sql](api/supabase/migrations/20260317_013_stable_festival_slug_support.sql) if you want stable `/f/<slug>` links.
2. Keep private/admin-only fields out of that public view.
3. Configure the worker vars above.
4. Deploy the worker for `*.renfo.app/api/*`.
5. The clients read `/api/festivals` once the worker is configured.

## Supabase auth and submission workflows

The web app currently supports:

- sign up / sign in / sign out
- browser session persistence
- automatic `public.profiles` bootstrap
- festival edit submissions
- festival create submissions
- reviewer/admin moderation flows
- `My Submissions`

The worker exposes:

- `POST /api/festival-edits`
- `GET /api/festival-edits`
- `POST /api/festival-creates`
- `GET /api/festival-creates`
- `GET /api/admin/festival-edits?status=pending`
- `GET /api/admin/festival-creates?status=pending`
- `POST /api/admin/festival-edits/:submissionId/approve`
- `POST /api/admin/festival-edits/:submissionId/reject`
- `POST /api/admin/festival-creates/:submissionId/approve`
- `POST /api/admin/festival-creates/:submissionId/reject`

Request requirements:

- Send `Authorization: Bearer <access_token>`.
- Send JSON with `festivalId`, `proposedChanges`, and optional `submissionNotes`.

Example payload:

```json
{
  "festivalId": 31,
  "proposedChanges": {
    "dateBegin": "2026-04-04",
    "dateEnd": "2026-04-26",
    "timeBegin": "10:00:00",
    "timeEnd": "18:00:00",
    "website": "https://www.avalonfaire.com",
    "tickets": "https://www.avalonfaire.com/tickets"
  },
  "submissionNotes": "Confirmed dates and ticket link from the festival website."
}
```

Required migration sequence before enabling the submission/review workflows:

- [api/supabase/migrations/20260305_002_festival_editing_security_hardening.sql](api/supabase/migrations/20260305_002_festival_editing_security_hardening.sql)
- [api/supabase/migrations/20260306_003_festival_create_submissions.sql](api/supabase/migrations/20260306_003_festival_create_submissions.sql)
- [api/supabase/migrations/20260306_004_festival_create_required_fields_update.sql](api/supabase/migrations/20260306_004_festival_create_required_fields_update.sql)
- [api/supabase/migrations/20260309_005_fix_festivals_id_sequence.sql](api/supabase/migrations/20260309_005_fix_festivals_id_sequence.sql) when festival IDs were backfilled manually
- [api/supabase/migrations/20260309_006_festival_revision_log_create_submission_support.sql](api/supabase/migrations/20260309_006_festival_revision_log_create_submission_support.sql)
- [api/supabase/migrations/20260310_007_transactional_festival_review_workflows.sql](api/supabase/migrations/20260310_007_transactional_festival_review_workflows.sql)
- [api/supabase/migrations/20260310_008_edit_submission_clearing_support.sql](api/supabase/migrations/20260310_008_edit_submission_clearing_support.sql) if you want approved edits to clear optional fields
- [api/supabase/migrations/20260310_010_submission_asset_upload_support.sql](api/supabase/migrations/20260310_010_submission_asset_upload_support.sql) for moderated asset uploads

## Festival asset migration

When migrating legacy public asset keys like `tx-af-logo.png` into the hashed R2 structure used by `logoKey`, `mapKey`, and `campKey`, run:

```bash
cd api
npm run migrate:festival-assets -- --sql-output festival-asset-backfill.sql --report-output festival-asset-report.json
```

Dry run is the default. Re-run with `--apply` after reviewing the generated report:

```bash
cd api
npm run migrate:festival-assets -- --apply --sql-output festival-asset-backfill.sql --report-output festival-asset-report.json
```

Required environment:

- `R2_BUCKET_NAME`
- `R2_S3_ENDPOINT`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`

Optional environment:

- `R2_REGION`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_FESTIVALS_VIEW`

The script scans legacy keys, maps them to festivals using `state + abbreviation`, copies assets into `festivals/{festivalId}/{assetType}.{hash}.{ext}`, and emits SQL to backfill the asset-key columns.

## CI

The monorepo quality gate lives at [.github/workflows/quality.yml](.github/workflows/quality.yml). It runs package-local checks for both `web/` and `api/`.

## Notes

- Keep `.p8` keys out of git.
- If you rename worker routes or bindings in Cloudflare, keep [api/wrangler.jsonc](api/wrangler.jsonc) aligned.
- `_headers` and `_redirects` in `web/` remain web-deploy concerns and should stay there.
