# Change Playbook

This is the default order of operations for common Renfo changes.

## Backend contract change

1. Update `api/` contract or worker behavior.
2. Update migrations if needed.
3. Update `web/` and `ios/` consumers.
4. Run API validation, then client validation.

## Web-only UI change

1. Keep the work inside `web/`.
2. Avoid touching `api/` unless the UI truly needs a contract change.
3. Run `web` lint/tests and browser checks when practical.

## iOS-only UI change

1. Keep the work inside `ios/`.
2. Reuse existing services/managers where possible.
3. Avoid backend logic drift from `api/`.

## Migration or schema change

1. Add a new migration in `api/supabase/migrations/`.
2. Update backend docs if operator steps changed.
3. Update worker/client code only where required by the new schema.

## Operational script change

1. Keep the script in `api/scripts/`.
2. Make side effects explicit.
3. Prefer dry-run support for destructive or wide-reaching changes.
