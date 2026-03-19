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
- `lib/`
- `contracts/`
- `supabase/migrations/`
- `scripts/`
- `test/`
- `wrangler.jsonc`

## Commands

```bash
cd api
npm ci
npm run check
npm run migrate:festival-assets -- --help
```

## Notes

- Treat `/api/*` behavior here as the contract used by both `web/` and `ios/`.
- Keep the route/auth summary in `contracts/` aligned with implementation changes.
- Put migrations here, not in `web/` or `ios/`.
- Keep client-facing examples and cross-app architecture notes in the root docs when they apply to more than one app.
