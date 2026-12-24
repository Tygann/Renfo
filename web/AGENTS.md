# Renfo Web

## Scope

- `web/` owns the browser client, static assets, client-side config, and web-only tests.
- Backend routes, migrations, review logic, and backend scripts live in `../api/`, not here.

## Project map

- `src/react-entry.tsx` creates the single React root; `src/ui/` contains typed components and presentation stores.
- `src/main.js` coordinates existing domain, auth, network, and browser platform adapters. Keep new presentation state in React, not in additional imperative renderers.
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
- React owns its rendered nodes. Do not use `innerHTML`, `replaceChildren`, native DOM reparenting or duplicate handlers on React-owned content. Browser SDKs, focus/gesture controllers, and existing specialized draft/audit adapters may own descendants only of their designated empty hosts.
- Prefer typed, explicit domain/view contracts and preserve the native uncontrolled input validation and existing receipt, owner and stale-generation guards.

## Validation

- After JavaScript or TypeScript changes, run `npm run lint` and `npm run typecheck`.
- After behavior changes, run `npm run test:run`.
- After formatting-sensitive edits, run `npm run format:check` when practical.
- After meaningful UI flow changes, run `npm run test:browser` in Chromium and WebKit.
- After production build or PWA changes, run `npm run build` and `npm run test:production-offline`. Source fixture checks alone do not prove the compiled app shell.

## UI guidance

- Preserve the existing glass/panel visual language unless explicitly asked to redesign it.
- Keep mobile behavior readable and tappable.
- Reuse existing badges, footer groups, and panel surface patterns before inventing new variants.
