# Renfo Web Source

## Scope

- `src/` is the browser runtime for the web client.

## Rules

- Keep this subtree focused on client rendering, client state, and calling `/api/*`.
- Do not put backend validation, moderation logic, or schema ownership here.
- If a UI change depends on a contract change, update `api/` first or in the same task.
- Prefer extending an existing feature/lib module before inventing a new top-level pattern.

## Validation

- Run `npm run lint` after JS changes.
- Run `npm run test:run` after behavior changes.
