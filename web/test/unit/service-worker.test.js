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
  expect(stores.has("renfo-app-shell-v53")).toBe(true);
  const styleAssets = ["/styles.css", "/styles/ui.css", "/styles/mobile.css"];
  offline = true;
  for (const path of ["/index.html", ...styleAssets, ...modules]) {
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
  expect(reloads).toHaveLength(modules.length + styleAssets.length + 1);
  expect(new Set(reloads)).toEqual(new Set(["no-cache"]));
});
