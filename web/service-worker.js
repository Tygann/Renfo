const APP_SHELL_CACHE_NAME = "renfo-app-shell-v62";
const FESTIVAL_FEED_CACHE_NAME = "renfo-festival-feed-v1";
const EXTERNAL_ASSET_CACHE_NAME = "renfo-external-assets-v3";
const ACTIVE_CACHE_NAMES = [
  APP_SHELL_CACHE_NAME,
  FESTIVAL_FEED_CACHE_NAME,
  EXTERNAL_ASSET_CACHE_NAME,
];

const FESTIVAL_FEED_STATE_HEADER = "X-Renfo-Data-State";
const FESTIVAL_FEED_SOURCE_HEADER = "X-Renfo-Data-Source";
const FESTIVAL_FEED_STALE_AS_OF_HEADER = "X-Renfo-Stale-As-Of";
const FESTIVAL_FEED_URL = "/api/festivals";

const APP_SHELL_URLS = [
  "/",
  "/index.html",
  "/config.js",
  "/styles.css",
  "/styles/tokens.css",
  "/styles/base.css",
  "/styles/ui.css",
  "/styles/mobile.css",
  "/site.webmanifest",
  "/src/app/bootstrap.js",
  "/src/app/settings.js",
  "/src/features/auth.js",
  "/src/features/badge-api.js",
  "/src/features/badges.js",
  "/src/features/badge-view.js",
  "/src/features/bulk-review-ui.js",
  "/src/features/bulk-review.js",
  "/src/features/detail.js",
  "/src/features/edit-submission-receipt.js",
  "/src/features/contribution-receipt.js",
  "/src/ui/submissions/ContributionRecovery.tsx",
  "/src/ui/account/PeopleState.ts",
  "/src/ui/account/People.tsx",
  "/src/ui/account/InviteQRCode.tsx",
  "/src/ui/account/InviteQRCode.css",
  "/src/ui/account/SocialSession.ts",
  "/src/features/festival-card.ts",
  "/src/ui/detail/FestivalCardDialog.tsx",
  "/src/ui/settings/SupportDiagnostics.tsx",
  "/src/ui/settings/FestivalVisibilityPreference.tsx",
  "/styles/support-diagnostics.css",
  "/src/features/editing.js",
  "/src/features/festival-feed.js",
  "/src/features/favorites.js",
  "/src/features/festival-route.js",
  "/src/features/festival-submission-schema.js",
  "/src/features/icons.js",
  "/src/features/loading-skeletons.js",
  "/src/features/map.js",
  "/src/features/mobile-sheet.js",
  "/src/features/modal.js",
  "/src/features/settings-navigation.js",
  "/src/features/account-form.js",
  "/src/features/avatar-editor.js",
  "/src/features/account-password.js",
  "/src/features/submission-queue-view.js",
  "/src/features/review-card-display.js",
  "/src/features/review-menu.js",
  "/src/features/review-queue.js",
  "/src/features/pending-review-cache.js",
  "/src/features/review-sort.js",
  "/src/features/review-submitters.js",
  "/src/features/review.js",
  "/src/features/schedule-api.js",
  "/src/features/schedule-display.js",
  "/src/features/schedule-icons.js",
  "/src/features/schedule-inline.js",
  "/src/features/schedule-review.js",
  "/src/features/schedule-ui.js",
  "/src/features/search-bar.js",
  "/src/features/segmented-selection.js",
  "/src/features/state-select.js",
  "/src/features/submission-api.js",
  "/src/features/submission-assets.js",
  "/src/features/submission-form-renderer.js",
  "/src/features/submission-forms.js",
  "/src/features/submission-status-picker.js",
  "/src/features/submission-ui.js",
  "/src/features/submissions-menu.js",
  "/src/lib/auth.js",
  "/src/lib/account-actions.js",
  "/src/lib/account-capabilities.js",
  "/src/lib/authenticated-request.js",
  "/src/lib/festival-utils.js",
  "/src/lib/location.js",
  "/src/lib/map-selection.js",
  "/src/lib/us-states.js",
  "/src/lib/weather.js",
  "/src/features/startup-feedback.tsx",
  "/src/features/submission-card.js",
  "/src/main.js",
  "/src/types.js",
  "/assets/images/favicon.ico",
  "/assets/images/renfo-app-icon.png",
  "/assets/images/renfo-banner.png",
  "/assets/images/renfo-logo.png",
  "/assets/images/crown.png",
  "/assets/images/favorite-heart.png",
  "/assets/images/sign-in-with-apple-black.png",
  "/assets/images/sign-in-with-apple-white.png",
  "/assets/licenses/phosphor-MIT.txt",
  "/assets/licenses/qrcode-generator-MIT.txt",
];

// Populated by the production packager with the exact compiled graph.
const REQUIRED_APP_SHELL_URLS = [];
const REQUIRED_NAVIGATION_ASSETS = [];
const REQUIRED_NAVIGATION_BUILD = null;

const EXTERNAL_SCRIPT_URLS = [
  "https://cdn.apple-mapkit.com/mk/5.81.65/mapkit.core.js",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2",
];

function normalizeFestivalFeedDataState(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return normalized === "stale" ? "stale" : "live";
}

function isCacheableResponse(response) {
  return Boolean(response) && (response.ok || response.type === "opaque");
}

function buildSameOriginRequest(pathname) {
  return new Request(new URL(pathname, self.location.origin).toString(), {
    cache: "reload",
  });
}

function buildExternalRequest(url) {
  return new Request(url, {
    cache: "reload",
    credentials: "omit",
    mode: "cors",
  });
}

function buildFestivalFeedCacheRequest() {
  return buildSameOriginRequest(FESTIVAL_FEED_URL);
}

function isCompiledAsset(pathname) {
  return pathname.startsWith("/build-assets/");
}
function isValidShellResponse(pathname, response) {
  if (!response?.ok) return false;
  const type = (response.headers.get("Content-Type") ?? "").toLowerCase();
  if (pathname === "/" || pathname === "/index.html") return type.includes("text/html");
  if (pathname.endsWith(".js") || pathname.endsWith(".mjs"))
    return type.includes("javascript") || type.includes("ecmascript");
  if (pathname.endsWith(".css")) return type.includes("text/css");
  if (pathname.endsWith(".woff2")) return type.includes("font/woff2");
  return true;
}
async function isCurrentNavigationResponse(response) {
  if (!REQUIRED_NAVIGATION_ASSETS.length) return isCacheableResponse(response);
  if (!isValidShellResponse("/", response)) return false;
  try {
    const markup = await response.clone().text();
    if (REQUIRED_NAVIGATION_BUILD) {
      const graph = markup.match(
        /<meta\s+name=["']renfo-build["']\s+content=["']([^"']+)["']/,
      )?.[1];
      const number =
        markup.match(
          /<meta\s+name=["']renfo-build-number["']\s+content=["']([^"']+)["']/,
        )?.[1] ?? null;
      if (
        graph !== REQUIRED_NAVIGATION_BUILD.revision ||
        number !== REQUIRED_NAVIGATION_BUILD.number
      )
        return false;
    }
    const references = new Set(
      [...markup.matchAll(/(?:src|href)=["'](\/build-assets\/[^"']+)["']/g)].map(
        (match) => match[1],
      ),
    );
    return (
      REQUIRED_NAVIGATION_ASSETS.every((asset) => references.has(asset)) &&
      [...references].every((asset) => REQUIRED_APP_SHELL_URLS.includes(asset))
    );
  } catch {
    return false;
  }
}
async function warmRequiredAppShell() {
  if (!REQUIRED_APP_SHELL_URLS.length) return;
  const cache = await caches.open(APP_SHELL_CACHE_NAME);
  await Promise.all(
    REQUIRED_APP_SHELL_URLS.map(async (pathname) => {
      const request = buildSameOriginRequest(pathname);
      const response = await fetch(request);
      if (
        !isValidShellResponse(pathname, response) ||
        (["/", "/index.html"].includes(pathname) &&
          !(await isCurrentNavigationResponse(response)))
      )
        throw new Error(`Required offline shell asset unavailable: ${pathname}`);
      await cache.put(request, response);
    }),
  );
}
async function warmCache(cacheName, requests) {
  const cache = await caches.open(cacheName);
  await Promise.allSettled(
    requests.map(async (request) => {
      const response = await fetch(request);
      if (!isCacheableResponse(response)) return;
      await cache.put(request, response);
    }),
  );
}

async function isValidFestivalFeedResponse(response) {
  if (!response?.ok) return false;
  try {
    return Array.isArray(await response.clone().json());
  } catch (_) {
    return false;
  }
}

async function warmFestivalFeedCache() {
  const cache = await caches.open(FESTIVAL_FEED_CACHE_NAME);
  const request = buildFestivalFeedCacheRequest();

  try {
    const response = await fetch(request);
    if (!(await isValidFestivalFeedResponse(response))) return;

    const cachedResponse = await cache.match(request);
    const dataState = normalizeFestivalFeedDataState(
      response.headers.get(FESTIVAL_FEED_STATE_HEADER),
    );
    if (dataState === "live" || !(await isValidFestivalFeedResponse(cachedResponse))) {
      await cache.put(request, response.clone());
    }
  } catch (_) {}
}

function buildStaleFestivalFeedResponse(response, dataSource = "service-worker-cache") {
  const headers = new Headers(response.headers);
  headers.set(FESTIVAL_FEED_STATE_HEADER, "stale");
  headers.set(FESTIVAL_FEED_SOURCE_HEADER, dataSource);

  const staleAsOf =
    headers.get(FESTIVAL_FEED_STALE_AS_OF_HEADER) ||
    headers.get("Last-Modified") ||
    new Date().toISOString();
  headers.set(FESTIVAL_FEED_STALE_AS_OF_HEADER, staleAsOf);
  headers.set("Cache-Control", "no-store");

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function handleNavigationRequest(request) {
  const cache = await caches.open(APP_SHELL_CACHE_NAME);

  try {
    const response = await fetch(request, { cache: "no-cache" });
    // A network navigation may be a later deployment. Serve it online, but
    // retain this worker's coherent prior HTML for offline until the new worker
    // installs its own complete chunk graph.
    if (await isCurrentNavigationResponse(response)) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (_) {
    return (
      (await cache.match(request)) ||
      (await cache.match(buildSameOriginRequest("/"))) ||
      (await cache.match(buildSameOriginRequest("/index.html"))) ||
      new Response("Offline shell unavailable.", {
        status: 503,
        statusText: "Service Unavailable",
      })
    );
  }
}

async function handleAppShellRequest(request) {
  const cache = await caches.open(APP_SHELL_CACHE_NAME);
  const pathname = new URL(request.url).pathname;
  const immutable = isCompiledAsset(pathname);
  if (immutable) {
    const cached = await cache.match(request);
    if (isValidShellResponse(pathname, cached)) return cached;
  }
  try {
    let response = await fetch(request, { cache: immutable ? "default" : "no-cache" });
    // Pages fallback HTML can enter the browser HTTP cache under an immutable
    // compiled URL. Bypass that cached response once, never cache wrong MIME.
    // Ordinary network/status failures and valid immutable responses are unchanged.
    if (immutable && response.ok && !isValidShellResponse(pathname, response))
      response = await fetch(request, { cache: "reload" });
    if (immutable && !isValidShellResponse(pathname, response)) {
      return new Response("Compiled asset unavailable.", {
        status: 503,
        statusText: "Service Unavailable",
      });
    }
    if (
      ["/", "/index.html"].includes(pathname)
        ? await isCurrentNavigationResponse(response)
        : isCacheableResponse(response)
    )
      await cache.put(request, response.clone());
    return response;
  } catch (_) {
    const cached = await cache.match(request);
    return cached && (!immutable || isValidShellResponse(pathname, cached))
      ? cached
      : new Response("Offline asset unavailable.", {
          status: 503,
          statusText: "Service Unavailable",
        });
  }
}

async function handleExternalAssetRequest(request) {
  const cache = await caches.open(EXTERNAL_ASSET_CACHE_NAME);

  try {
    const response = await fetch(request);
    if (isCacheableResponse(response)) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (_) {
    return (
      (await cache.match(request)) ||
      new Response("Offline dependency unavailable.", {
        status: 503,
        statusText: "Service Unavailable",
      })
    );
  }
}

async function handleFestivalFeedRequest(request) {
  const cache = await caches.open(FESTIVAL_FEED_CACHE_NAME);
  const cacheKey = buildFestivalFeedCacheRequest();
  const cachedResponse = await cache.match(cacheKey);
  const usableCachedResponse = (await isValidFestivalFeedResponse(cachedResponse))
    ? cachedResponse
    : null;

  try {
    const response = await fetch(request);
    if (!response.ok) {
      if (usableCachedResponse) {
        return buildStaleFestivalFeedResponse(usableCachedResponse);
      }
      return response;
    }

    if (!(await isValidFestivalFeedResponse(response))) {
      if (usableCachedResponse)
        return buildStaleFestivalFeedResponse(usableCachedResponse);
      return new Response(
        JSON.stringify({
          error: "festival_feed_invalid",
          message: "Could not load festivals. Please try again.",
        }),
        {
          status: 502,
          headers: {
            "Cache-Control": "no-store",
            "Content-Type": "application/json; charset=utf-8",
          },
        },
      );
    }

    const dataState = normalizeFestivalFeedDataState(
      response.headers.get(FESTIVAL_FEED_STATE_HEADER),
    );
    if (dataState === "live" || !usableCachedResponse) {
      await cache.put(cacheKey, response.clone());
    }

    return response;
  } catch (_) {
    if (usableCachedResponse) {
      return buildStaleFestivalFeedResponse(usableCachedResponse);
    }
    return new Response(
      JSON.stringify({
        error: "festival_feed_unavailable",
        message: "Offline and no saved festival data is available yet.",
      }),
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "application/json; charset=utf-8",
        },
      },
    );
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // A broken release must not replace a working offline cache. External SDK
      // and feed warmups remain optional and cannot block an otherwise valid shell.
      await warmRequiredAppShell();
      await Promise.allSettled([
        warmCache(
          APP_SHELL_CACHE_NAME,
          APP_SHELL_URLS.filter(
            (pathname) => !REQUIRED_APP_SHELL_URLS.includes(pathname),
          ).map((pathname) => buildSameOriginRequest(pathname)),
        ),
        warmCache(
          EXTERNAL_ASSET_CACHE_NAME,
          EXTERNAL_SCRIPT_URLS.map((url) => buildExternalRequest(url)),
        ),
        warmFestivalFeedCache(),
      ]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter(
            (cacheName) =>
              cacheName.startsWith("renfo-") && !ACTIVE_CACHE_NAMES.includes(cacheName),
          )
          .map((cacheName) => caches.delete(cacheName)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const requestUrl = new URL(event.request.url);
  const isSameOrigin = requestUrl.origin === self.location.origin;

  // Authentication callbacks are network-only, never stored or served offline.
  if (isSameOrigin && requestUrl.pathname === "/auth/callback") {
    event.respondWith(fetch(event.request, { cache: "no-store" }));
    return;
  }

  if (isSameOrigin && requestUrl.pathname === FESTIVAL_FEED_URL) {
    event.respondWith(handleFestivalFeedRequest(event.request));
    return;
  }

  if (event.request.mode === "navigate") {
    event.respondWith(handleNavigationRequest(event.request));
    return;
  }

  if (EXTERNAL_SCRIPT_URLS.includes(requestUrl.toString())) {
    event.respondWith(handleExternalAssetRequest(event.request));
    return;
  }

  if (isSameOrigin && !requestUrl.pathname.startsWith("/api/")) {
    event.respondWith(handleAppShellRequest(event.request));
  }
});
