# Festival sharing and links

The detail menu uses native `ShareLink` with `https://www.renfo.app/f/{slug}` and a numeric ID fallback, matching the original web client's canonical links. Incoming HTTPS links accept only `www.renfo.app` and `renfo.app`, `/f/{slug-or-id}` or the legacy root `?festival=` query. External hosts, credentials, explicit ports and malformed paths are ignored. `renfo://f/{slug-or-id}` is an app-only entry point for integrations and simulator verification; shared links always use HTTPS.

ContentView owns the incoming link. FestivalView presents a native full-screen navigation stack without replacing normal map/list navigation. Cached matching listings render immediately; otherwise the link screen refreshes the feed. It shows loading, unavailable, or network-error states with retry, and Done returns to the existing screen. New links replace the current destination. No sign-in is required to view a festival.

## Website association and release

`web/.well-known/apple-app-site-association` declares `XKQ424HQ33.com.tyler.Renfo`, verified against the build's simulated application identifier. `web/_headers` sets JSON content type for this extensionless file. The app entitlement includes both website domains. No backend rules or web UI changed.

Deploy the original `web/` site with its `.well-known` directory included. Both HTTPS hosts must serve the association file directly with status 200, JSON content type and no redirect; a redirected apex host needs separate hosting configuration for this path. Confirm the release provisioning profile includes Associated Domains. Apple caches association files, so end-to-end checks must use a properly signed device build after deployment and CDN propagation. Do not erase simulator data to test link routing.

Deployment follow-up on 2026-10-02: pushed `be8bf0a` to `main` through the existing Git-connected release. The www association endpoint now returns HTTP 200, `application/json`, no redirect, and the exact committed JSON. Cloudflare rule `2ca85c8cd0dd4bf48fd724ee1b22791e` now matches `(http.host eq "renfo.app" and http.request.uri.path ne "/.well-known/apple-app-site-association")`. Both hosts serve the exact JSON directly with HTTP 200 and JSON content type. The existing apex homepage redirect remains unchanged. Apple's www association CDN now returns HTTP 200 and matching JSON; the apex CDN still returned 404 immediately after the exception was saved. Website-to-app Universal Link handoff is not yet verified; the iPhone is unavailable in Xcode. `swcutil verify` could not run without root access. App routing was verified through the custom scheme, which does not verify Apple's domain association.

## Verification

`./ios/scripts/test-festival-links.sh` verifies canonical sharing, path/query parsing, slug/ID matching, rejection of external/malformed URLs, app identity, domains and JSON hosting headers. The normally signed iOS simulator build passed without warnings. Simulator checks covered warm ID links, cold slug links, unavailable listings, native sharing, link routing from the Map tab in the tabbed layout, retained sign-in and existing detail/weather/map behavior. Account contract/race tests also passed. Native sharing opens the existing website URL even before association deployment.
