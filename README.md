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

Running `npm install` at the repo root also configures the repo-managed Git hooks path for this clone, so pushes run the same `npm run ci:check` gate locally before GitHub Actions does. If needed, you can reapply that setup manually with `npm run setup:githooks`.

App-specific guides:

- [api/README.md](api/README.md)
- [web/README.md](web/README.md)
- [ios/README.md](ios/README.md)

Architecture docs:

- [docs/architecture/monorepo-boundaries.md](docs/architecture/monorepo-boundaries.md)
- [docs/architecture/change-playbook.md](docs/architecture/change-playbook.md)

Operations docs:

- [docs/operations/README.md](docs/operations/README.md)

API contract docs:

- [api/contracts/README.md](api/contracts/README.md)

## Repo structure

- `api/worker.js`: Cloudflare Worker entrypoint that composes route handlers for `/api/*`.
- `api/routes/`: route modules for public and authenticated worker endpoints.
- `api/domain/`: backend workflow and service-layer orchestration.
- `api/lib/`: backend helpers for HTTP handling, Supabase access, WeatherKit, submissions, and assets.
- `api/supabase/migrations/`: source of truth for backend schema and workflow migrations.
- `api/scripts/`: backend operational scripts.
- `api/test/unit/`: backend unit tests for worker helpers and scripts.
- `api/wrangler.jsonc`: worker routes, bindings, and vars.
- `web/index.html`: browser bootstrap and pinned external SDK includes.
- `web/src/react-entry.tsx` and `web/src/ui/`: React 19 / TypeScript application and typed presentation state.
- `web/src/main.js`: existing data, authentication, browser platform, and workflow coordination.
- `web/src/app/`: browser bootstrap and app-level helpers.
- `web/src/features/`: UI helpers split by concern.
- `web/src/lib/`: client-side helpers such as auth, weather fetch orchestration, and map utilities.
- `web/styles/`: layered web styles.
- `web/test/unit/`: web unit tests.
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

### iOS

Open `ios/Renfo.xcodeproj` in Xcode. The iOS app should consume the worker/API contract rather than carrying backend logic of its own.

Operational details that change more often than the repo layout now live under [docs/operations/](docs/operations/README.md) and [api/README.md](api/README.md).

## CI

The monorepo quality gate lives at [.github/workflows/quality.yml](.github/workflows/quality.yml). It runs package-local checks for both `web/` and `api/`.

## Notes

- Keep `.p8` keys out of git.
- If you rename worker routes or bindings in Cloudflare, keep [api/wrangler.jsonc](api/wrangler.jsonc) aligned.
- `_headers` and `_redirects` in `web/` remain web-deploy concerns. The build copies them into the generated `web/dist/` Pages artifact.
