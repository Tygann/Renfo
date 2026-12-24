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

### Appearance and build identity

- A saved `renfo.theme` (`system`, `light`, `dark`) is applied before the initial CSS paint and reconciled from storage on browser foreground restoration; the resolved effective theme controls CSS, browser metadata and MapKit together. The existing preference remains local to this browser/PWA, not an account setting.
- The optional original MIT Liquid Glass renderer is pinned in `vendor/liquid-glass/` and lazy-loaded for the accepted stationary panel controls. It samples only the local toolbar/row within its panel, never the map, unrelated festival content or another glass/menu surface. One shared context uses the standard WebGL major-performance-caveat refusal and an ephemeral local check for explicitly software-only rendering; no adapter identifier is retained or transmitted. A bounded startup/resume frame budget keeps slow devices on the native fallback. It is decorative and removed while hidden or suspended; native host styling and interaction remain available if WebGL/the optional chunk is unavailable, a performance budget is exceeded, or reduced-motion/transparency/forced-colors preferences apply. Do not add artificial shadows, additional glass treatments, or replace menu semantics. License/provenance notices are in `assets/licenses/`.
- About identifies the executing compiled HTML, never the currently deployed server marker. Main-push builds of the existing GitHub Actions Quality workflow show `Build <run number>`; reruns show `Build <run number>.<attempt>` when the attempt is greater than one. Numbers may have gaps; native iOS builds are independent. Local/unrecognized builds fall back to the short graph fingerprint. The generated HTML retains the graph fingerprint and, when valid, the build number; a service worker caches only matching shell identity and chunk graph. Offline and rollback continue to identify the build actually running. The separate `/_renfo-web-revision.txt` marker remains the exact deployed web source tree for deployment convergence, not the About label.
