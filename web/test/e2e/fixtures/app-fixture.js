import {
  festivalsPayload,
  weatherPayload,
  lucideStubScript,
  mapkitStubScript,
} from "./app-fixture-data.mjs";

export async function stubMobileApp(page, options = {}) {
  // Auth is either intentionally unconfigured or mocked by the caller.
  // Do not allow the external SDK or analytics to stall a local fixture.
  await page.route(
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2",
    (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: "/* fixture auth boundary */",
      }),
  );
  // Production analytics is deliberately outside deterministic UI fixtures.
  await page.route("https://static.cloudflareinsights.com/**", (route) => route.abort());

  const { festivalResponseDelayMs = 0, standaloneApp = false } = options;

  await page.addInitScript(
    ({ standaloneApp: isStandalone }) => {
      try {
        Object.defineProperty(globalThis.Navigator.prototype, "serviceWorker", {
          configurable: true,
          get() {
            return {
              register: async () => ({ scope: "/" }),
              getRegistrations: async () => [],
              controller: null,
            };
          },
        });
      } catch (_) {}

      if (isStandalone) {
        try {
          Object.defineProperty(globalThis.Navigator.prototype, "standalone", {
            configurable: true,
            get() {
              return true;
            },
          });
        } catch (_) {}
      }
    },
    { standaloneApp },
  );

  await page.route("https://cdn.apple-mapkit.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: mapkitStubScript,
    });
  });

  await page.route(
    "https://unpkg.com/lucide@1.49.0/dist/umd/lucide.min.js",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: lucideStubScript,
      });
    },
  );

  await page.route("**/api/festivals", async (route) => {
    if (festivalResponseDelayMs > 0) {
      await new Promise((resolve) => {
        setTimeout(resolve, festivalResponseDelayMs);
      });
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "Cache-Control": "no-store",
        "Last-Modified": "Mon, 16 Mar 2026 12:00:00 GMT",
        "X-Renfo-Data-State": "live",
      },
      body: JSON.stringify(festivalsPayload),
    });
  });

  await page.route("**/api/weather**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(weatherPayload),
    });
  });
}
