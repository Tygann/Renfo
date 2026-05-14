# Renfo Web v2

`web-v2/` is the long-term React + TypeScript rebuild of the Renfo web client.
It is intentionally separate from the current production `web/` app so the new
architecture can evolve safely on the current branch without half-converting the
legacy frontend.

## Stack

- React
- TypeScript
- Vite
- React Router
- TanStack Query
- CSS Modules with shared design tokens
- Static deploy compatible output

## Current scope

- Implemented:
  - browse route
  - typed festival data layer over `GET /api/festivals`
  - URL-backed filters
  - map/list coordination
  - route-aware festival detail experience
- Scaffolded:
  - auth
  - account
  - submissions
  - review/admin
  - shared UI primitives and providers

## Local development

From the repo root:

```bash
npm install
npm run dev:web-v2
```

Or from this app root:

```bash
cd web-v2
npm install
npm run dev
```

The Vite server runs at `http://127.0.0.1:4174`.

By default, local `/api/*` requests are proxied to `https://dev.renfo.app`.
To point the frontend at a different worker target during development, set:

```bash
RENFO_API_PROXY_TARGET=http://127.0.0.1:8787
```

before starting the Vite server.
