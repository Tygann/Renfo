import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { expect, it } from "vitest";
import production from "../../scripts/prepare-production.cjs";

it("warms the complete production chunk graph instead of unbuilt source URLs", () => {
  const source = readFileSync(
    new URL("../../service-worker.js", import.meta.url),
    "utf8",
  );
  const worker = production.generatedWorker(
    source,
    [
      "/build-assets/index-fixture.js",
      "/build-assets/runtime-fixture.js",
      "/build-assets/index-fixture.css",
      "/build-assets/search-font-fixture.woff2",
    ],
    "fixture-revision",
  );
  const paths = worker.match(/const APP_SHELL_URLS = \[[\s\S]*?\];/)[0];
  expect(paths).toContain("/build-assets/index-fixture.js");
  expect(paths).toContain("/build-assets/runtime-fixture.js");
  expect(paths).toContain("/build-assets/index-fixture.css");
  expect(paths).toContain("/build-assets/search-font-fixture.woff2");
  expect(paths).not.toContain("/src/");
  expect(paths).toContain("/site.webmanifest");
  expect(paths).toContain("/config.js");
  expect(worker).toContain(
    'const APP_SHELL_CACHE_NAME = "renfo-app-shell-fixture-revision";',
  );
  expect(worker).toContain('const FESTIVAL_FEED_CACHE_NAME = "renfo-festival-feed-v1";');
  expect(worker).toContain("buildStaleFestivalFeedResponse");
});

it("does not activate an incomplete or wrong-content-type compiled app shell", async () => {
  const { runInNewContext } = await import("node:vm");
  const source = readFileSync(
    new URL("../../service-worker.js", import.meta.url),
    "utf8",
  );
  const worker = production.generatedWorker(
    source,
    [
      "/build-assets/main-example.js",
      "/build-assets/index-example.css",
      "/build-assets/search-font-example.woff2",
    ],
    "test",
    ["/build-assets/main-example.js", "/build-assets/index-example.css"],
  );
  for (const badType of [
    "not-found",
    "text/html",
    "wrong-shell",
    "bad-font",
    "missing-font",
    null,
  ]) {
    const handlers = new Map(),
      stores = new Map();
    let activated = false,
      requests = 0,
      newerShell = false,
      offline = false;
    runInNewContext(worker, {
      Request,
      Response,
      URL,
      Headers,
      Promise,
      Date,
      self: {
        location: { origin: "https://renfo.test" },
        addEventListener: (name, handler) => handlers.set(name, handler),
        skipWaiting: async () => {
          activated = true;
        },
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
      fetch: async (request) => {
        requests++;
        if (offline) throw new Error("offline");
        const pathname = new URL(request.url).pathname;
        if (
          (pathname === "/build-assets/main-example.js" && badType === "not-found") ||
          (pathname.endsWith(".woff2") && badType === "missing-font")
        )
          return new Response("missing", { status: 404 });
        const type = pathname.endsWith(".woff2")
          ? badType === "bad-font"
            ? "text/html"
            : "font/woff2"
          : pathname === "/build-assets/main-example.js" &&
              badType &&
              badType !== "bad-font" &&
              badType !== "missing-font"
            ? badType
            : pathname.endsWith(".js")
              ? "application/javascript"
              : pathname.endsWith(".css")
                ? "text/css"
                : "text/html";
        const html =
          newerShell || badType === "wrong-shell"
            ? '<script src="/build-assets/other-release.js"></script>'
            : '<script src="/build-assets/main-example.js"></script><link href="/build-assets/index-example.css" rel="stylesheet">';
        return new Response(
          pathname === "/" || pathname === "/index.html" || pathname.startsWith("/f/")
            ? html
            : pathname,
          { headers: { "Content-Type": type } },
        );
      },
    });
    let installation;
    handlers.get("install")({
      waitUntil: (promise) => {
        installation = promise;
      },
    });
    if (badType) {
      await expect(installation).rejects.toThrow(
        "Required offline shell asset unavailable",
      );
      expect(activated).toBe(false);
    } else {
      await installation;
      expect(activated).toBe(true);
      const warmed = requests;
      let response;
      handlers.get("fetch")({
        request: new Request("https://renfo.test/build-assets/main-example.js"),
        respondWith: (promise) => {
          response = promise;
        },
      });
      expect((await response).ok).toBe(true);
      expect(requests).toBe(warmed);
      newerShell = true;
      const navigation = {
        method: "GET",
        url: "https://renfo.test/f/example",
        mode: "navigate",
      };
      handlers.get("fetch")({
        request: navigation,
        respondWith: (promise) => {
          response = promise;
        },
      });
      expect(await (await response).text()).toContain("other-release.js");
      offline = true;
      handlers.get("fetch")({
        request: navigation,
        respondWith: (promise) => {
          response = promise;
        },
      });
      expect(await (await response).text()).toContain("main-example.js");
    }
  }
});

it("inserts only a valid exact generated build fingerprint into the compiled shell", () => {
  const revision = "966d56778eb6ee55cc44";
  const shell = "<html><head><title>Renfo</title></head><body></body></html>";
  const built = production.withBuildIdentifier(shell, revision);
  expect(built).toContain('<meta name="renfo-build" content="966d56778eb6ee55cc44" />');
  expect(built).toContain("</head>");
  expect(() => production.withBuildIdentifier(shell, "not-a-revision")).toThrow();
  expect(() => production.withBuildIdentifier(built, revision)).toThrow();
});

it("derives a production web number from the existing main-push Quality workflow", () => {
  const environment = {
    GITHUB_ACTIONS: "true",
    GITHUB_WORKFLOW: "Quality",
    GITHUB_EVENT_NAME: "push",
    GITHUB_REF: "refs/heads/main",
    GITHUB_RUN_NUMBER: "412",
    GITHUB_RUN_ATTEMPT: "1",
  };
  expect(production.productionBuildNumber(environment)).toBe("412");
  expect(
    production.productionBuildNumber({ ...environment, GITHUB_RUN_ATTEMPT: "2" }),
  ).toBe("412.2");
  for (const invalid of [
    { GITHUB_RUN_NUMBER: "0" },
    { GITHUB_RUN_NUMBER: "bad" },
    { GITHUB_RUN_ATTEMPT: "0" },
    { GITHUB_RUN_ATTEMPT: "x" },
    { GITHUB_EVENT_NAME: "pull_request" },
    { GITHUB_REF: "refs/heads/feature" },
    { GITHUB_ACTIONS: "false" },
    { GITHUB_WORKFLOW: "other" },
  ])
    expect(production.productionBuildNumber({ ...environment, ...invalid })).toBeNull();
  expect(production.productionBuildNumber({})).toBeNull();
  const shell = "<html><head></head><body></body></html>",
    rev = "966d56778eb6ee55cc44";
  expect(production.withBuildIdentifier(shell, rev, "412.2")).toContain(
    '<meta name="renfo-build-number" content="412.2" />',
  );
  expect(production.withBuildIdentifier(shell, rev, "bad")).not.toContain(
    'name="renfo-build-number"',
  );
  expect(production.releaseIdentity("fixture graph", "412")).not.toBe(
    production.releaseIdentity("fixture graph", "412.2"),
  );
  expect(production.releaseIdentity("fixture graph", null)).toBe(
    production.releaseIdentity("fixture graph", "bad"),
  );
});

it("an installed worker rejects later HTML with the same chunks but a different running build number", async () => {
  const { runInNewContext } = await import("node:vm");
  const template = readFileSync(
    new URL("../../service-worker.js", import.meta.url),
    "utf8",
  );
  const graph = "abcdefabcdefabcdefab";
  const chunk = "/build-assets/index-fixture.js";
  const a = { revision: graph, number: "412" };
  const identity = production.releaseIdentity(graph, a.number);
  const script = production.generatedWorker(template, [chunk], identity, [chunk], a);
  const check = runInNewContext(script + "\nisCurrentNavigationResponse", {
    Request,
    Response,
    URL,
    Headers,
    Date,
    Promise,
    self: { location: { origin: "https://renfo.test" }, addEventListener() {} },
  });
  const response = (revision, number) =>
    new Response(
      production.withBuildIdentifier(
        `<html><head><script src="${chunk}"></script></head></html>`,
        revision,
        number,
      ),
      { headers: { "Content-Type": "text/html" } },
    );
  expect(await check(response(graph, "412"))).toBe(true);
  expect(await check(response(graph, "412.2"))).toBe(false);
  expect(await check(response("11111111111111111111", "413"))).toBe(false);
  expect(await check(response(graph, null))).toBe(false);
});

it("retains the exact self-hosted Inter font license in the public assets", () => {
  const require = createRequire(import.meta.url);
  const css = require.resolve("@tygann/glasskit/search-font.css");
  const license = resolve(dirname(css), "../../licenses/inter-OFL.txt");
  const publicLicense = new URL("../../assets/licenses/inter-OFL.txt", import.meta.url);
  expect(readFileSync(publicLicense)).toEqual(readFileSync(license));
});

it("sets noindex only on the exact preview custom hostname", () => {
  const headers = readFileSync(new URL("../../_headers", import.meta.url), "utf8");
  const blocks = headers.trim().split(/\n\s*\n/);
  const noindex = blocks.filter((block) => /X-Robots-Tag: noindex/i.test(block));
  expect(noindex).toEqual(["https://dev.renfo.app/*\n  X-Robots-Tag: noindex"]);
});
