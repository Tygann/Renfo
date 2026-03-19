# API Domain

## Scope

- `domain/` contains backend business workflows and service-layer orchestration.
- Put multi-step backend behavior here when it is more than a simple utility but should not live directly in route files.

## Rules

- Keep HTTP request parsing and response shaping in `routes/`, not here.
- Keep raw protocol helpers in `lib/`, not here.
- Prefer grouping by workflow boundary such as auth, submission review, asset promotion, or cache invalidation.
- If a function coordinates Supabase, R2, auth, and moderation behavior together, it likely belongs here.

## Validation

- Run `npm run lint` and `npm run test:run` from `api/` after changing domain services.
