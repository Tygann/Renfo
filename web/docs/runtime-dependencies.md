# Runtime dependency updates

The browser page and service worker pin these tested CDN versions:

| SDK             | Version |
| --------------- | ------- |
| Lucide          | 1.49.0  |
| Supabase JS     | 2.117.2 |
| Apple MapKit JS | 5.81.65 |

Update the script URL in `index.html` and the matching external cache inventory in `service-worker.js` together. Bump both shell and external cache revisions when updating SDK versions so offline sessions cannot silently retain the old vendor bundle. Update browser test intercepts when their exact URLs change.

Before pushing an update, verify the pinned URLs return JavaScript, run web lint/unit/format checks, and run Chromium and WebKit browser suites. Smoke-test the deployed app with real SDKs: map initialization and festival selection, rendered icons, and account initialization. Fixture tests deliberately mock SDKs for deterministic application-flow coverage, so they do not replace the real-SDK smoke test.

The dependency test checks exact versions and page/cache agreement without relying on CDN availability in CI. No browser secrets or backend credentials belong in this inventory.
