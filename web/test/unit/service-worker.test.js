import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";

it("warms every runtime module on installation and serves it on the first offline reload", async () => {
  const source = readFileSync(
    new URL("../../service-worker.js", import.meta.url),
    "utf8",
  );
  const modules = readdirSync(new URL("../../src", import.meta.url), { recursive: true })
    .filter((path) => path.endsWith(".js"))
    .map((path) => `/src/${path.replaceAll("\\", "/")}`);
  const handlers = new Map();
  const stores = new Map();
  let offline = false;
  const reloads = [];
  const origin = "https://renfo.test";
  runInNewContext(source, {
    Request,
    Response,
    URL,
    Headers,
    Date,
    Promise,
    self: {
      location: { origin },
      addEventListener: (name, handler) => handlers.set(name, handler),
      skipWaiting: async () => {},
    },
    caches: {
      open: async (name) => {
        if (!stores.has(name)) stores.set(name, new Map());
        const cache = stores.get(name);
        return {
          put: async (request, response) => cache.set(request.url, response.clone()),
          match: async (request) => cache.get(request.url)?.clone(),
        };
      },
    },
    fetch: async (request, options) => {
      if (options) reloads.push(options.cache);
      if (offline) throw new Error("offline");
      return new Response(request.url, {
        headers: { "Content-Type": "text/javascript" },
      });
    },
  });
  let installation;
  handlers.get("install")({
    waitUntil: (promise) => {
      installation = promise;
    },
  });
  await installation;
  // A Home Screen layout update must install a new coherent shell cache.
  expect(stores.has("renfo-app-shell-v62")).toBe(true);
  const styleAssets = ["/styles.css", "/styles/ui.css", "/styles/mobile.css"];
  const newReactAssets = [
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
    "/assets/licenses/qrcode-generator-MIT.txt",
  ];
  offline = true;
  for (const path of ["/index.html", ...styleAssets, ...modules, ...newReactAssets]) {
    let response;
    handlers.get("fetch")({
      request: new Request(`${origin}${path}`),
      respondWith: (promise) => {
        response = promise;
      },
    });
    expect((await response).status, path).toBe(200);
    expect(await (await response).text()).toBe(`${origin}${path}`);
  }
  expect(reloads).toHaveLength(
    modules.length + styleAssets.length + newReactAssets.length + 1,
  );
  expect(new Set(reloads)).toEqual(new Set(["no-cache"]));
  let callback;
  handlers.get("fetch")({
    request: new Request(origin + "/auth/callback?code=fictional"),
    respondWith: (promise) => {
      callback = promise;
    },
  });
  await expect(callback).rejects.toThrow("offline");
  expect(reloads.at(-1)).toBe("no-store");
  offline = false;
  handlers.get("fetch")({
    request: new Request(origin + "/auth/callback?code=fictional"),
    respondWith: (promise) => {
      callback = promise;
    },
  });
  expect((await callback).status).toBe(200);
  for (const path of ["/api/people", "/api/account/delete"]) {
    let intercepted = false;
    handlers.get("fetch")({
      request: new Request(origin + path, { method: "POST" }),
      respondWith: () => {
        intercepted = true;
      },
    });
    expect(intercepted).toBe(false);
  }
  for (const cache of stores.values())
    expect(
      [...cache.keys()].some(
        (url) =>
          url.includes("/auth/callback") ||
          url.includes("/api/people") ||
          url.includes("/api/account/delete"),
      ),
    ).toBe(false);
});

it("keeps a usable offline catalog when a successful HTTP response is malformed", async () => {
  const source = readFileSync(
    new URL("../../service-worker.js", import.meta.url),
    "utf8",
  );
  const handlers = new Map();
  const stores = new Map();
  let feed = [{ id: 901, name: "Fixture Festival" }];
  let offline = false;
  const origin = "https://renfo.test";
  runInNewContext(source, {
    Request,
    Response,
    URL,
    Headers,
    Date,
    Promise,
    self: {
      location: { origin },
      addEventListener: (name, handler) => handlers.set(name, handler),
      skipWaiting: async () => {},
    },
    caches: {
      open: async (name) => {
        if (!stores.has(name)) stores.set(name, new Map());
        const cache = stores.get(name);
        return {
          put: async (request, response) => cache.set(request.url, response.clone()),
          match: async (request) => cache.get(request.url)?.clone(),
        };
      },
    },
    fetch: async () => {
      if (offline) throw new Error("offline");
      return new Response(JSON.stringify(feed), {
        headers: { "Content-Type": "application/json" },
      });
    },
  });

  async function fetchFeed() {
    let response;
    handlers.get("fetch")({
      request: new Request(`${origin}/api/festivals`),
      respondWith: (promise) => {
        response = promise;
      },
    });
    return response;
  }
  expect(await (await fetchFeed()).json()).toEqual(feed);
  feed = { error: "Not a catalog" };
  const fallback = await fetchFeed();
  expect(fallback.headers.get("X-Renfo-Data-State")).toBe("stale");
  expect(await fallback.json()).toEqual([{ id: 901, name: "Fixture Festival" }]);
  offline = true;
  expect(await (await fetchFeed()).json()).toEqual([
    { id: 901, name: "Fixture Festival" },
  ]);

  offline = false;
  feed = [];
  const empty = await fetchFeed();
  expect(await empty.json()).toEqual([]);
  expect(empty.headers.get("X-Renfo-Data-State")).not.toBe("stale");

  // A malformed HTTP 200 with no usable cached copy must not be an empty state.
  stores.clear();
  feed = { error: "Not a catalog" };
  expect((await fetchFeed()).status).toBe(502);
});
