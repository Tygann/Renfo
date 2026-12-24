# React ownership and release architecture

Renfo Web uses React 19, strict TypeScript, and Vite for the browser interface. The React migration intentionally preserves the existing design system, API contracts, and browser-native input behavior. It does not introduce a new backend, authentication provider, map library, glass UI library, or native iOS requirement.

## Application ownership

- `src/react-entry.tsx` commits one React root before starting the existing browser coordination module. `src/ui/AppShell.tsx` and the `shell/` components define the stable panel/overlay structure.
- `src/ui/catalog/` owns the festival list, grouped results, loading and retry states, and visible filter-control presentation. The controller supplies normalized records and retained local preferences.
- `src/ui/detail/` owns selected festival metadata, links, image fallbacks, weather states, and the published schedule. Existing domain utilities provide validated URLs, regional dates, and grouping.
- `src/ui/account/`, `settings/`, and `badges/` own account presentation, route visibility, badge cards, dates and nearby check-in choices. Authentication, account revision checks, and verified receipt processing still live in the existing application/feature adapters.
- `src/ui/submissions/` owns standard and schedule-review cards, comparison state, guarded decision controls, and schema-driven native form structure. Forms intentionally use uncontrolled browser inputs; controller adapters handle draft serialization, validation, upload and idempotency. The inline schedule editor has explicit empty adapter slots; the four React-owned date inputs are never moved or removed by its controller.
- `src/ui/map/` owns stable map/sheet host lifecycles and visible map-control presentation. MapKit retains one instance and owns its map-container descendants, camera, markers and Look Around views. The tested sheet gesture controller retains native pointer events, snap geometry, fold/orientation rules and cleanup.
- `src/ui/monitor/` owns run history, status, retry, discovery leads and proposal-link presentation. Existing specialized admin audit drill-down content is an explicit mounted DOM adapter inside the empty audit details body; its read-only evidence loaders, pagination, copy-prompt behavior and authorization remain unchanged. No new automatic scheduling or approval behavior is added.

There is one application root. Components that need synchronous compatibility with existing browser adapters publish into stable, otherwise empty React portals through `SurfaceRegistry`. Do not move or directly rewrite React-owned children. SDKs that replace their own icon or widget DOM must do so in isolated ref hosts. Browser focus, inert overlays, canvas crop interactions, native input values, and pointer geometry are intentional platform adapters rather than React-rendered simulations.

The source coordinator and existing framework-independent domain/API helpers remain JavaScript where rewriting them would add risk without changing the browser architecture. New UI presentation contracts are TypeScript; legacy adapter declarations describe the precise boundary. Old pure formatting and fixture-only renderer exports are retained for regression coverage.

## Development and build

Run from the monorepo root with Node 22 and the pinned npm lockfile:

```sh
npm ci
npm run dev:web
npm run check:web
npm run build --workspace web
npm run test:browser --workspace web
npm run test:production-offline --workspace web
```

Vite's local server returns a fixture-required error for API paths unless the test or development environment provides an explicit endpoint. It never implicitly proxies to the production API.

The build compiles the application to hashed assets in `web/dist/build-assets`, preserves public icon/manifest/config URLs, copies Pages headers, redirects and associations, and generates the service worker from the exact verified chunk inventory. The production shell is versioned as one coherent unit; an incomplete compiled-shell installation must not activate over a previously working offline version. Hash-named assets are immutable and cache-first after verification. The public festival feed retains its separate validated cache plus explicit stale-data notice. Account and mutation responses are not cached as public feed data.

Cloudflare Pages deployment uses `web/dist/`. The tested source candidate must be built again from the pinned lockfile, and the source tree marker is served at the existing revision endpoint. Preserve the previous Pages deployment and source commit for rollback; never publish an unverified preview branch.

## Verification

- Keep existing API and native isolation checks unchanged. Run strict web typecheck, lint, unit and formatting checks.
- Run both Chromium and WebKit browser suites, including folded/unfolded standalone Duo fixture geometry, real group/filter actions, sign-in/account/role transitions, review approval guards, stale catalog loading, and fresh-location check-in denial. Fixture APIs and SDKs never perform real mutations.
- Run the actual built PWA offline regression. It serves the exact compiled chunks and generated worker on a non-preview local loopback hostname, replacing only external SDK script URLs with deterministic fixture equivalents in the served shell/worker. It checks actual worker registration, exact hashed assets, cached catalog/stale notice and offline canonical festival deep link. This does not replace a real-SDK post-deployment smoke test or hands-on Safari/Duo verification.
- Compare existing browser screenshots in dark and light themes and narrow/wide layouts against the pre-migration baseline. No new visual theme is part of this migration.

A separate visual experiment may use a glass component library for review, but production uses the existing CSS design system until explicitly approved.
