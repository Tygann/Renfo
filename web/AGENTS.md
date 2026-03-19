# Renfo Web

## Scope

- `web/` owns the browser client, static assets, client-side config, and web-only tests.
- Backend routes, migrations, review logic, and backend scripts live in `../api/`, not here.

## Project map

- `src/main.js` is the main UI orchestration layer.
- `src/features/` contains feature helpers split by concern.
- `src/lib/` contains browser-side helpers.
- `styles/base.css`, `styles/ui.css`, and `styles/mobile.css` define the visual system.
- `service-worker.js` owns offline shell and cached feed behavior for the web client.
- `docs/` contains web-facing product and UI notes.

## Editing rules

- Prefer small, surgical diffs over broad refactors.
- Preserve current UI patterns unless the task explicitly asks for a UI change.
- Do not move backend/data workflow logic back into `web/`.
- If a change requires worker routes, migrations, or backend validation updates, make those changes in `api/` and keep `web/` as the consumer.
- Do not put secrets into client-side files such as `config.js` or inline HTML.

## Validation

- After JavaScript changes, run `npm run lint`.
- After behavior changes, run `npm run test:run`.
- After formatting-sensitive edits, run `npm run format:check` when practical.
- After meaningful UI flow changes, run `npm run test:browser` when practical, or call out that you did not.

## UI guidance

- Preserve the existing glass/panel visual language unless explicitly asked to redesign it.
- Keep mobile behavior readable and tappable.
- Reuse existing badges, footer groups, and panel surface patterns before inventing new variants.
