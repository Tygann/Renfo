# Renfo Web

`web/` owns the browser client.

## What lives here

- browser UI and state orchestration
- client-side auth/session handling
- service worker behavior
- static assets and styles
- web unit/e2e tests

## Key files

- `index.html`
- `config.js`
- `src/main.js`
- `src/features/`
- `src/lib/`
- `service-worker.js`
- `test/unit/`
- `test/e2e/`

## Commands

```bash
cd web
npm ci
npm run serve
npm run check
npm run test:browser
```

## Notes

- `web/` consumes backend behavior from `api/`; it should not own worker routes, migrations, or backend scripts.
- Keep static deploy concerns such as `_headers` and `_redirects` here.
- The local preview server always serves the `web/` directory, even when started from the monorepo root through `npm run dev:web`.
- Use the root docs for repo-wide architecture and change workflow guidance.
