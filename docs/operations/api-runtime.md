# API Runtime

## Worker route pattern

- `renfo.app/api/*`, `www.renfo.app/api/*`, and `web.renfo.app/api/*` -> `renfo-api`
- `dev.renfo.app/api/*` explicitly uses the production API for the existing local preview.
- Other subdomains do not inherit production API routing. A future staging service
  must use its own routes, secrets, and storage bindings.

## Web deployment

Cloudflare Pages project: `renfo-web` (formerly `renfo`). Its hostname remains
`renfo.pages.dev`; its custom domain remains `web.renfo.app`.
Production uses the `main` branch and serves the static files from `web/`.
The GitHub Quality workflow publishes after lint, unit, and browser checks pass.
It compares the Git tree for `web/` with the revision served by `web.renfo.app`, so
backend-only and iOS-only changes do not upload an already published web tree.

For cutover, add the GitHub Actions repository secret `RENFO_PAGES_DEPLOY_TOKEN`
with Account → Cloudflare Pages → Edit access for the Renfo account. After the
first successful GitHub Actions publish, disable automatic production branch
deployments in the Pages project's Branch control settings. This is the current
configuration: GitHub Actions handles production and Cloudflare's Git integration
handles opt-in previews. To request a preview, push a `preview/*` branch with
changes under `web/**`. Ordinary PR branches still run their GitHub checks, but
do not automatically publish Pages previews. Preview builds do not replace the
production deploy or its verification.

## Deployments

Cloudflare Workers Builds is connected to `Tygann/Renfo` (verified in the
dashboard on 2026-09-26). Production branch: `main`; project root: `api`.
GitHub's `.github/workflows/quality.yml` runs checks; Cloudflare owns deployment.
Do not add a second push-to-production workflow alongside Workers Builds.
The Worker build root is `api/`, where `.node-version` requests Node 22 for the
Wrangler 4 deploy step. Set the Workers Builds build variable `NODE_VERSION=22`
as well: its runtime detection currently reads the repository root `.nvmrc`
(Node 20) before it enters `api/`. The repository root `.nvmrc` is for the
other packages.

Local deployments use Node 22 or later and a Cloudflare login:

```powershell
cd C:\Developer\Renfo\api
npx --yes wrangler@4.141.0 login
npm run deploy:dry-run
npm run deploy
```

Both npm deployment commands run backend lint/tests first. Wrangler is pinned
in the command to avoid silently changing deployment tooling. `keep_vars=true`
retains dashboard runtime variables; existing Worker secrets are not stored in
the repository. SQL migrations are applied separately, before dependent Worker
code; they are not automatically run during a Git build.

For Workers Builds use `npm run check` as the build command,
`npx --yes wrangler@4.141.0 deploy` as the deploy command, and
`npx --yes wrangler@4.141.0 versions upload` for non-production versions. Watch
`api/**`, `package.json`, `package-lock.json`, and `eslint.shared.cjs` (the older
`api/*` watch is also harmless). Keep the production root at `api`, not the
monorepo root. Node must be 22+ for this Wrangler version.

The schedule migration was applied and a matching Worker deployed directly
through Wrangler on 2026-09-26; foundation commit `70b38db` was also pushed to
`main`. Migration 021 adds private monitoring state; it does not start a runner.
Do not roll back the code by pushing an older checkout.
Use `npx --yes wrangler@4.141.0 deployments list` for the current
deployment/version IDs before a rollback.

## Worker vars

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

## Worker bindings

Defined in [api/wrangler.jsonc](../../api/wrangler.jsonc):

- `FESTIVAL_SNAPSHOT_KV`
- `SUBMISSION_ASSETS_PRIVATE`
- `FESTIVAL_ASSETS_PUBLIC`

## Web preview assumptions

Recommended preview flow for the web client:

1. Start the local static server for `web/` with `npm run dev:web` from the repo root, or `npm run serve` from `web/`.
2. Ensure the `renfo-dev` Cloudflare tunnel is running and targets `http://127.0.0.1:4173`.
3. Open `https://dev.renfo.app` so MapKit and WeatherKit behave like production.

Preview behavior:

- `http://127.0.0.1:4173` is the canonical local web preview origin.
- `https://dev.renfo.app` should point at that local origin through Cloudflare Tunnel for device testing and Apple SDK behavior.
- Local preview intentionally bypasses the service worker on `dev.renfo.app`, `localhost`, and `127.0.0.1` so file edits appear on refresh without requiring a commit or deployment.

Example local tunnel config:

- [cloudflared-config.example.yml](cloudflared-config.example.yml)

Notes:

- Keep actual tunnel UUIDs and credential files out of git.
- If you use a different local port, update both your local server command and the tunnel config together.
