const APP_SHELL_CACHE_NAME = "renfo-app-shell-v32";
const FESTIVAL_FEED_CACHE_NAME = "renfo-festival-feed-v1";
const EXTERNAL_ASSET_CACHE_NAME = "renfo-external-assets-v2";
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
  "/assets/images/badges/new-braunfels-enamel-v1.png",
  "/assets/images/badges/texas-enamel-v1.png",
  "/assets/images/badges/sherwood-enamel-v1.png",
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
  "/src/features/editing.js",
  "/src/features/festival-feed.js",
  "/src/features/festival-route.js",
  "/src/features/festival-submission-schema.js",
  "/src/features/icons.js",
  "/src/features/loading-skeletons.js",
  "/src/features/map.js",
  "/src/features/mobile-sheet.js",
  "/src/features/modal.js",
  "/src/features/settings-navigation.js",
  "/src/features/account-form.js",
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
  "/src/lib/authenticated-request.js",
  "/src/lib/festival-utils.js",
  "/src/lib/location.js",
  "/src/lib/map-selection.js",
  "/src/lib/us-states.js",
  "/src/lib/weather.js",
  "/src/features/startup-feedback.js",
  "/src/features/submission-card.js",
  "/src/main.js",
  "/src/types.js",
  "/assets/images/favicon.ico",
  "/assets/images/renfo-app-icon.png",
  "/assets/images/renfo-banner.png",
  "/assets/images/renfo-logo.png",
  "/assets/images/crown.png",
];

const EXTERNAL_SCRIPT_URLS = [
  "https://cdn.apple-mapkit.com/mk/5.81.65/mapkit.core.js",
  "https://unpkg.com/lucide@1.49.0/dist/umd/lucide.min.js",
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

async function warmFestivalFeedCache() {
  const cache = await caches.open(FESTIVAL_FEED_CACHE_NAME);
  const request = buildFestivalFeedCacheRequest();

  try {
    const response = await fetch(request);
    if (!response.ok) return;

    const cachedResponse = await cache.match(request);
    const dataState = normalizeFestivalFeedDataState(
      response.headers.get(FESTIVAL_FEED_STATE_HEADER),
    );
    if (dataState === "live" || !cachedResponse) {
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
    if (isCacheableResponse(response)) {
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

  try {
    const response = await fetch(request, { cache: "no-cache" });
    if (isCacheableResponse(response)) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (_) {
    return (
      (await cache.match(request)) ||
      new Response("Offline asset unavailable.", {
        status: 503,
        statusText: "Service Unavailable",
      })
    );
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

  try {
    const response = await fetch(request);
    if (!response.ok) {
      if (cachedResponse) {
        return buildStaleFestivalFeedResponse(cachedResponse);
      }
      return response;
    }

    const dataState = normalizeFestivalFeedDataState(
      response.headers.get(FESTIVAL_FEED_STATE_HEADER),
    );
    if (dataState === "live" || !cachedResponse) {
      await cache.put(cacheKey, response.clone());
    }

    return response;
  } catch (_) {
    if (cachedResponse) {
      return buildStaleFestivalFeedResponse(cachedResponse);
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
      await Promise.allSettled([
        warmCache(
          APP_SHELL_CACHE_NAME,
          APP_SHELL_URLS.map((pathname) => buildSameOriginRequest(pathname)),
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
          .filter((cacheName) => !ACTIVE_CACHE_NAMES.includes(cacheName))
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
