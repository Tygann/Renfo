# Renfo API

## Scope

- `worker.js` is the Cloudflare Worker entrypoint and public `/api/*` contract.
- `lib/` contains backend helpers and business logic.
- `domain/` contains backend workflows and service-layer orchestration.
- `supabase/migrations/` is the source of truth for backend schema and workflow changes.
- `scripts/` contains backend operational tooling.
- `test/` contains backend tests.

## Rules

- Prefer backward-compatible API changes unless the task explicitly allows a contract break.
- Keep request/response behavior explicit: params, auth requirements, validation, errors, caching, and side effects.
- Centralize backend validation and moderation behavior here rather than in `web/` or `ios/`.
- Keep route handlers thin. Move reusable backend workflows into `domain/`.
- Keep client-only rendering concerns out of `api/`.
- When changing migrations or approval flows, treat those changes as backend-authoritative for both clients.

## Validation

- After changing worker or helper behavior, run `npm run test:run` from `api/`.
- After changing backend JS files, run `npm run lint` from `api/`.
- If changing endpoint behavior, call out affected clients in `web/` and `ios/`.

## Notes

- `supabase/migrations/`, `domain/`, and `worker.js` should stay aligned.
- `scripts/` may depend on values from `web/config.js` for convenience, but ownership stays in `api/`.
