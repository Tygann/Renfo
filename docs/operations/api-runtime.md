# API Runtime

## Worker route pattern

- `*.renfo.app/api/*` -> `renfo-api`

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
