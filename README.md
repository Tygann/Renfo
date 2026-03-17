# Renfo Web

Renfo map + festival detail web app with a Cloudflare Worker WeatherKit proxy.

## Project structure

- `index.html`: page markup + third-party script includes.
- `styles.css`: CSS entrypoint that imports layered style files.
- `styles/tokens.css`: theme variables and color-scheme tokens.
- `styles/base.css`: global/page-level layout and base controls.
- `styles/ui.css`: list/detail panel component styles.
- `styles/mobile.css`: mobile-specific overrides.
- `src/main.js`: main orchestration (map wiring + UI state + rendering).
- `src/features/`: UI feature helpers split by concern (`auth`, `detail`, `editing`, `icons`, `map`, `review`).
- `src/lib/festival-utils.js`: festival/data formatting and grouping helpers.
- `src/lib/auth.js`: Supabase Auth client helpers and profile bootstrap.
- `src/lib/weather.js`: forecast fetching, mapping, and caching.
- `src/types.js`: shared JSDoc typedefs (`Festival`, `WeatherForecast`).
- `config.js`: runtime client config (`MAPKIT_TOKEN`, weather endpoint, assets URL).
- `assets/images/`: app images (brand logo, crown marker glyph, favicon).
- `cloudflare/api-worker.js`: WeatherKit proxy + public festivals API worker.
- `cloudflare/lib/`: worker utility modules (`http`, `supabase`, `weatherkit`).
- `supabase/migrations/`: versioned SQL migrations for feed view and editing security hardening.
- `docs/festival-editing-architecture.md`: recommended panel-based editing architecture for the next phase.
- `wrangler.jsonc`: worker name/routes/vars for deploys.

## Code map

- `src/main.js`
  - `loadFestivals()`: fetches festivals from `/api/festivals`.
  - `renderListGrouped()`: renders the grouped/sorted left list.
  - `updateDetailPanel()`: hydrates the right-side detail panel.
  - `renderDetailWeather()`: renders forecast state/rows for selected festival.
  - `main()`: app bootstrap (MapKit init, events, initial render).
- `src/lib/festival-utils.js`
  - `getDerivedFestivalStatus()`: computes active/upcoming/inactive/discontinued.
  - `sortFestivals()`: sort strategy for list rendering.
  - `getResourceEntries()`: resource link generation for detail panel.
- `src/lib/weather.js`
  - `fetchWeatherForecast()`: proxy/direct WeatherKit fetch path.
  - `getWeatherForecast()`: cached weather accessor used by UI.
- `cloudflare/api-worker.js`
  - Worker entrypoint for `/api/weather` and `/api/festivals` requests, token generation, caching, and CORS.

## Local preview workflow (recommended)

Use your tunnel-backed dev domain so MapKit and WeatherKit both behave like production.

1. Start your local server (VS Code Live Server on `127.0.0.1:5500`).
2. Ensure the Cloudflare tunnel connector is running (`renfo-dev`).
3. Open `https://dev.renfo.app` for preview (instead of `http://127.0.0.1:5500`).

## API worker routing

Current route pattern:

- `*.renfo.app/api/*` -> `renfo-api`

That allows both weather and festival API requests from production and subdomain previews.

## Worker vars/secrets

Set in Cloudflare Worker settings:

- `WEATHERKIT_TEAM_ID` (secret)
- `WEATHERKIT_SERVICE_ID` (secret)
- `WEATHERKIT_KEY_ID` (secret)
- `WEATHERKIT_P8` (secret)
- `SUPABASE_URL` (secret/text)
- `SUPABASE_API_KEY` (secret, preferred: Supabase publishable key for the public festivals view)
- `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY` (secret, required for admin review/approval endpoints)
- `CLOUDFLARE_API_TOKEN` (secret, required for global `/api/festivals` cache purges after an approval)
- `CLOUDFLARE_ZONE_ID` (text, required for global `/api/festivals` cache purges after an approval)
- `WEATHERKIT_TOKEN_TTL_SECONDS` (text, e.g. `1800`)
- `SUPABASE_FESTIVALS_VIEW` (text, default `public_festivals_feed`)
- `FESTIVALS_CACHE_TTL_SECONDS` (text, e.g. `900`)
- `ALLOWED_ORIGINS` (text, currently `https://*.renfo.app`)

## Festival API setup (phase 1)

This phase keeps Supabase as the source of truth and exposes a sanitized public read model through the existing Cloudflare Worker.

1. In Supabase, create a dedicated public feed view.
   - Run [supabase/migrations/20260305_001_public_festivals_feed.sql](supabase/migrations/20260305_001_public_festivals_feed.sql).
   - Also run [supabase/migrations/20260317_013_stable_festival_slug_support.sql](supabase/migrations/20260317_013_stable_festival_slug_support.sql) if you want stable `/f/<slug>` festival links instead of derived state/abbreviation fallbacks.
   - Adjust the source table name and any column mappings that differ from your schema.
   - Keep the view limited to public fields only.
2. In Supabase, keep private/admin-only fields out of that view.
   - `email` is currently included in the public feed in this repo because the site will use it later.
   - Add `slug` and `is_published` to the source table now if you want cleaner phase-2 expansion.
3. In Cloudflare Worker settings, add the Supabase values above.
   - `SUPABASE_API_KEY` should be a publishable key for phase 1, since the view itself is the public contract.
   - Reserve a secret/service key for later authenticated write flows only.
4. Deploy the worker after updating the route pattern to `*.renfo.app/api/*`.
5. The frontend reads `/api/festivals` directly once the worker is configured.

## Supabase Auth setup (phase 2)

The app now includes a client-side account modal powered by Supabase Auth.

1. In Supabase, go to `Authentication` -> `Providers`.
   - Enable `Email`.
   - Enable the email/password sign-in method you want to support.
2. In Supabase, go to `Authentication` -> `URL Configuration`.
   - Set `Site URL` to `https://www.renfo.app`.
   - Add any additional redirect URLs you need, for example `https://dev.renfo.app`.
3. In [config.js](config.js), set `SUPABASE_PUBLISHABLE_KEY` to your Supabase publishable key.
   - `SUPABASE_URL` is already checked into this repo because it is public.
   - Do not put your Supabase secret key in the client config.
4. The client will create or update a `profiles` row automatically after signup/sign-in if one does not already exist.
   - The current auth helper expects `public.profiles` to support `id`, `username`, and `email`.
   - Editing permissions are designed to use `public.profiles.role` as the single role source of truth.

Current auth scope:

- Sign up
- Sign in
- Sign out
- Session persistence in the browser
- Automatic profile bootstrap in `public.profiles`

The web app now also supports:

- submitting festival edit suggestions
- submitting new festival suggestions
- reviewing submissions for `editor` / `admin` roles
- viewing `My Submissions` in the settings/account flow

## Festival Asset Migration

When migrating legacy public asset keys like `tx-af-logo.png` into the hashed R2
structure used by `logoKey`, `mapKey`, and `campKey`, use:

```bash
npm run migrate:festival-assets -- --sql-output festival-asset-backfill.sql --report-output festival-asset-report.json
```

Dry run is the default. Re-run with `--apply` after reviewing the report:

```bash
npm run migrate:festival-assets -- --apply --sql-output festival-asset-backfill.sql --report-output festival-asset-report.json
```

Required environment:

- `R2_BUCKET_NAME`
- `R2_S3_ENDPOINT`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`

Optional environment:

- `R2_REGION` (defaults to `auto`)
- `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (fall back to values in [config.js](config.js) when present)
- `SUPABASE_FESTIVALS_VIEW` (defaults to `public_festivals_feed`)

The script scans legacy keys, maps them to festivals using `state + abbreviation`,
copies assets into `festivals/{festivalId}/{assetType}.{hash}.{ext}`, and emits SQL
to backfill the new asset-key columns.

## Submission asset upload setup

Phase 2 adds moderated asset uploads for create/edit submissions.

Run [supabase/migrations/20260310_010_submission_asset_upload_support.sql](supabase/migrations/20260310_010_submission_asset_upload_support.sql)
after the earlier submission/review migrations. That migration:

- adds `asset_uploads` JSON columns to the create/edit submission tables
- adds asset-aware approval functions
- reserves festival ids ahead of create approvals so approved assets publish to `festivals/{festivalId}/...`

Worker/bucket requirements:

- `SUBMISSION_ASSETS_PRIVATE`: R2 bucket binding for pending uploaded assets
- `FESTIVAL_ASSETS_PUBLIC`: R2 bucket binding for the public festival asset bucket (for example `renfo-assets`)

Recommended bucket shape:

- private bucket: pending create/edit submission uploads only
- public bucket: approved/published festival assets served from `assets.renfo.app`

New authenticated worker routes:

- `POST /api/festival-edits/:submissionId/assets`
- `POST /api/festival-creates/:submissionId/assets`
- `GET /api/submission-assets/:submissionType/:submissionId/:assetType`

Current UI behavior:

- signed-in users can attach optional `logo`, `map`, and `camp` images to create/edit submissions
- reviewers can preview uploaded assets before approving/rejecting
- approved assets are copied into the public R2 bucket and written into `logoKey`, `mapKey`, and `campKey`

## Festival edit submission API

The worker now exposes an authenticated submission endpoint:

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

The web UI now uses that endpoint from the festival detail panel's `Suggest Edit`
card when a signed-in user submits changes.
Editors and admins also get a reviewer UI from the account modal that consumes the
admin endpoints.

Request requirements:

- Send the current Supabase access token as `Authorization: Bearer <access_token>`.
- Send JSON with:
  - `festivalId`
  - `proposedChanges`
  - optional `submissionNotes`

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

The worker validates allowed fields and inserts into `public.festival_edit_submissions`
using the authenticated user's Supabase JWT, so your existing RLS policies remain
the write gate.

New festival submissions use `public.festival_create_submissions` with a separate
workflow and approval endpoint. Approved create submissions publish a new row into
`public.festivals`, then purge the cached festivals feed.

Run [supabase/migrations/20260305_002_festival_editing_security_hardening.sql](supabase/migrations/20260305_002_festival_editing_security_hardening.sql)
and [supabase/migrations/20260306_003_festival_create_submissions.sql](supabase/migrations/20260306_003_festival_create_submissions.sql),
then [supabase/migrations/20260306_004_festival_create_required_fields_update.sql](supabase/migrations/20260306_004_festival_create_required_fields_update.sql)
before enabling submission/review endpoints in production.

If your `public.festivals` table was backfilled with explicit `id` values, also run
[supabase/migrations/20260309_005_fix_festivals_id_sequence.sql](supabase/migrations/20260309_005_fix_festivals_id_sequence.sql)
so approved create submissions use the next unused festival id instead of colliding
with an existing row.

Also run
[supabase/migrations/20260309_006_festival_revision_log_create_submission_support.sql](supabase/migrations/20260309_006_festival_revision_log_create_submission_support.sql)
so approved create submissions write their audit rows without violating the
edit-submission foreign key on `festival_revision_log`.

Then run
[supabase/migrations/20260310_007_transactional_festival_review_workflows.sql](supabase/migrations/20260310_007_transactional_festival_review_workflows.sql)
so edit/create approvals happen transactionally in Supabase instead of as
multi-step worker-side writes.

If you want approved edit submissions to support clearing optional contact,
resource, social, and description fields, also run
[supabase/migrations/20260310_008_edit_submission_clearing_support.sql](supabase/migrations/20260310_008_edit_submission_clearing_support.sql).

The admin review endpoints verify the caller's Supabase account, check
`public.profiles.role`, then use the server-side secret key to publish approved
changes, record an audit row in `festival_revision_log`, and clear the cached
festival feed.

For the strongest publish behavior, also add:

- `CLOUDFLARE_API_TOKEN`: a token with cache purge access for the `renfo.app` zone
- `CLOUDFLARE_ZONE_ID`: the `renfo.app` zone ID

When those are present, the worker purges the festivals feed globally by cache
tag after an approval. Without them, the worker falls back to a local edge-only
cache delete.

## Development commands

- `npm run check`: run lint + automated tests.
- `npm run check:all`: run lint + tests + prettier check.
- `npm run ci:check`: CI quality gate (same as `check:all`).
- `npm run lint`: lint JavaScript files.
- `npm run lint:fix`: lint and auto-fix where possible.
- `npm run format`: format files with Prettier.
- `npm run format:check`: verify formatting without writing changes.
- `npm run test`: run Vitest in watch mode.
- `npm run test:run`: run Vitest once.
- `npm run test:browser`: run Playwright browser tests against the local harness.
- `npm run test:browser:headed`: run Playwright browser tests with a visible browser.

## CI quality gate

- `.github/workflows/quality.yml` runs on pushes to `main` and pull requests.
- It executes `npm ci` and `npm run ci:check`.

## Notes

- Keep `.p8` keys out of git (already covered by `.gitignore`).
- If you rename worker/routes in Cloudflare UI, keep `wrangler.jsonc` aligned.

## Cache behavior (Cloudflare)

- `_headers` defines caching for static site files when deployed on Cloudflare Pages.
- `_redirects` rewrites `/f/*` festival URLs back to `index.html` so direct deep links load the SPA shell on Cloudflare Pages.
- HTML/JS/CSS/config/data/manifest are set to `max-age=0, must-revalidate` so clients (including iOS Safari) check for updates quickly.
- `/assets/*` is cached for 7 days to keep image loads fast.
- `/api/festivals` is cached inside the worker using the configured TTL (`FESTIVALS_CACHE_TTL_SECONDS`, default `900`).
- Approved festival edits also trigger a tag-based Cloudflare purge for the cached festivals feed when `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID` are configured.
