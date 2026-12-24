# Renfo Web

`web/` owns the browser client.

## What lives here

- React 19 / TypeScript browser UI and state orchestration
- client-side auth/session handling
- service worker behavior
- static assets and styles
- web unit/e2e tests

## Key files

- `index.html`
- `config.js`
- `src/react-entry.tsx` and `src/ui/`: React application entry, shared components and presentation state.
- `src/main.js`: existing authenticated/domain and browser-platform coordination; not a second UI root.
- `src/features/`
- `src/lib/`
- `service-worker.js`
- `test/unit/`
- `test/e2e/`

## Commands

```bash
npm ci
npm run dev:web
npm run check:web
npm run build --workspace web
npm run test:browser --workspace web
npm run test:production-offline --workspace web
```

## Notes

- `web/` consumes backend behavior from `api/`; it should not own worker routes, migrations, or backend scripts.
- Keep static deploy concerns such as `_headers` and `_redirects` here.
- Vite serves the source client for local development; API requests are deliberately not proxied to production.
- Cloudflare Pages receives the built `web/dist/` output, not the source directory. The build generates the exact offline chunk inventory and cache revision.
- See [React ownership and release architecture](docs/react-architecture.md) for the component/adaptor boundaries and verification checklist.
- Use the root docs for repo-wide architecture and change workflow guidance.
