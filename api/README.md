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
