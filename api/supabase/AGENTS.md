# Renfo API Supabase

## Scope

- This subtree owns SQL migrations and migration-local documentation.

## Rules

- Treat migration history here as backend-authoritative for both clients.
- Prefer one coherent schema/workflow concern per migration file.
- Keep migration filenames ordered and timestamped consistently.
- When changing backend behavior that depends on schema, update the relevant docs in `api/README.md` or the root README.
- Do not put client-side assumptions or UI logic into SQL comments beyond what is needed to explain backend behavior.

## Safety

- Avoid editing old migrations unless the task explicitly requires it.
- Prefer additive migrations over rewriting existing history.
