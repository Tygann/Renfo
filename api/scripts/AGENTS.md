# Renfo API Scripts

## Scope

- This subtree owns backend operational scripts.

## Rules

- Default to explicit, reviewable behavior.
- Prefer dry-run support unless the script is intentionally write-only.
- Document required environment variables and outputs in the script usage text.
- Keep script ownership in `api/` even when a script reads convenience values from `web/config.js`.

## Safety

- Do not emit generated output into tracked paths unless the task explicitly requires it.
- Be explicit about side effects such as network writes, bucket writes, or SQL generation.
