// Tests the exact production bundle on a second loopback origin, which (unlike
// localhost/127.0.0.1) exercises real service-worker registration. Only external
// SDK URLs in served shell/worker responses are redirected to local fixtures;
// no production SDK, account, location or API mutation is used.
import fs from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";
import {
  festivalsPayload,
  weatherPayload,
  mapkitStubScript,
} from "../test/e2e/fixtures/app-fixture-data.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, "dist");
const mime = {
  ".js": "application/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};
const requestLog = [];
let badCompiledPath = null,
  badCompiledResponses = 0;
function response(res, status, type, body, extra = {}) {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store", ...extra });
  res.end(body);
}
const scripts = {
  "/fixture/mapkit.js": mapkitStubScript,
  "/fixture/supabase.js": "/* signed-out fixture */",
  "/fixture/analytics.js": "",
};
const app = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.2");
  requestLog.push([req.method, url.pathname]);
  if (req.method !== "GET") return response(res, 405, "text/plain", "Read-only fixture");
  if (url.pathname === badCompiledPath && badCompiledResponses++ === 0)
    return response(
      res,
      200,
      "text/html",
      "<html>stale SPA fallback, not a compiled asset</html>",
      {
        "cache-control": "public, max-age=31536000, immutable",
      },
    );
  if (url.pathname === "/api/festivals")
    return response(res, 200, "application/json", JSON.stringify(festivalsPayload), {
      "X-Renfo-Data-State": "live",
      "Last-Modified": "Mon, 16 Mar 2026 12:00:00 GMT",
    });
  if (url.pathname === "/api/weather")
    return response(res, 200, "application/json", JSON.stringify(weatherPayload));
  if (url.pathname.startsWith("/api/"))
    return response(
      res,
      404,
      "application/json",
      '{"error":"fixture_route_unavailable"}',
    );
  if (Object.hasOwn(scripts, url.pathname))
    return response(res, 200, "application/javascript", scripts[url.pathname]);
  let name = path.resolve(
    dist,
    "." + (url.pathname === "/" ? "/index.html" : url.pathname),
  );
  if (!name.startsWith(dist + path.sep)) return response(res, 403, "text/plain", "");
  if (!fs.existsSync(name) && !path.extname(name)) name = path.join(dist, "index.html");
  try {
    let data = await readFile(name);
    if (["index.html", "service-worker.js"].includes(path.basename(name))) {
      data = data
        .toString()
        .replaceAll(
          "https://cdn.apple-mapkit.com/mk/5.81.65/mapkit.core.js",
          "/fixture/mapkit.js",
        )
        .replaceAll(
          "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2",
          "/fixture/supabase.js",
        )
        .replace(
          /https:\/\/static\.cloudflareinsights\.com\/[^"\s]*/g,
          "/fixture/analytics.js",
        );
      if (path.basename(name) === "service-worker.js")
        data = data.replaceAll('"/fixture/', '"http://' + req.headers.host + "/fixture/");
    }
    return response(
      res,
      200,
      mime[path.extname(name)] || "application/octet-stream",
      data,
    );
  } catch {
    return response(res, 404, "text/plain", "Not found");
  }
});
let browser;
try {
  await new Promise((resolve) => app.listen(0, "127.0.0.2", resolve));
  const origin = "http://127.0.0.2:" + app.address().port;
  browser = await chromium.launch({
    executablePath: process.env.RENFO_CHROMIUM_EXECUTABLE || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  await context.route("https://assets.renfo.app/**", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: fs.readFileSync(path.join(dist, "assets/images/renfo-logo.png")),
    }),
  );
  const page = await context.newPage();
  const policyViolations = [];
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text()))
      policyViolations.push(message.text());
  });
  async function expectNativeLiveLightMaterial(selector, floatingCatalog) {
    const control = page.locator(selector);
    await expect(control).toHaveAttribute("data-lg-toolbar-item", "");
    await expect(control).toHaveCSS("height", "44px");
    const surface = control.locator("xpath=ancestor::*[@data-lg-toolbar][1]");
    await expect(surface).toHaveAttribute("data-lg-toolbar", "");
    await expect
      .poll(
        () =>
          surface.evaluate(
            (node) =>
              node.hasAttribute("data-lg-entered") ||
              node.hasAttribute("data-lg-fallback"),
          ),
        { timeout: 20000 },
      )
      .toBe(true);
    await expect(surface).toHaveAttribute("data-lg-appearance", "light");
    await expect(page.locator("html")).toHaveAttribute("data-gk-live-native", "light");
    // The approved mobile list material compensates for two translucent layers.
    // Detail remains the original 55% fill. Verify the intended DOM context
    // independently from the painted color; do not classify by observed opacity.
    const material = await surface.evaluate((node) => {
      const context = node.closest(
        '#mobileSheetShell[data-mode="list"]:is([data-snap="peek"],[data-snap="mid"])[data-lock="none"]',
      );
      const canvas = globalThis.document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = globalThis.getComputedStyle(node).backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      return {
        floatingCatalog: !!context,
        rgba: Array.from(ctx.getImageData(0, 0, 1, 1).data),
      };
    });
    expect(material.floatingCatalog).toBe(floatingCatalog);
    for (const channel of material.rgba.slice(0, 3))
      expect(Math.abs(channel - 248)).toBeLessThanOrEqual(1);
    const expectedAlpha = floatingCatalog ? 0.55 * 0.8 : 0.55;
    expect(Math.abs(material.rgba[3] / 255 - expectedAlpha)).toBeLessThanOrEqual(1 / 255);
    await expect(surface).toHaveCSS("backdrop-filter", /blur\(10px\)/);
    await expect(surface.locator(":scope > [data-lg-canvas]")).toHaveCSS(
      "visibility",
      "hidden",
    );
    const highlight = await surface.evaluate((node) => {
      const s = globalThis.getComputedStyle(node, "::before");
      return {
        fill: s.backgroundImage,
        border: s.borderImageSource,
        depth: globalThis.getComputedStyle(node).boxShadow,
        sheen: s.boxShadow,
        mask: s.maskImage || s.webkitMaskImage,
      };
    });
    if (
      highlight.fill !== "none" ||
      highlight.border !== "none" ||
      !/0px 3px 9px/.test(highlight.depth) ||
      !/inset.*inset/.test(highlight.sheen) ||
      !highlight.mask.includes("linear-gradient")
    )
      throw new Error("Missing approved native soft depth or unexpected sharp border");
  }
  async function expectSharedSearchFont() {
    const search = page.getByRole("searchbox", { name: "Search festivals" });
    await expect(search).toHaveCSS("font-size", "16px");
    await expect(search).toHaveCSS("font-weight", "460");
    await expect(search).toHaveCSS("font-family", /Inter Variable/);
    const loaded = await search.evaluate(async () =>
      (await globalThis.document.fonts.load('460 16px "Inter Variable"', "Search")).some(
        (entry) => entry.status === "loaded" && entry.family.includes("Inter Variable"),
      ),
    );
    if (!loaded) throw new Error("Shared search font did not load");
  }
  await page.goto(origin);
  await expect(page.locator("#list .rowTitle")).toHaveCount(2, { timeout: 20000 });
  // Read the actual minified production sheet, not just source CSS: the
  // Safari15 target may drop static unprefixed backdrop-filter declarations.
  await expect(page.locator("#mobileSheetShell")).toHaveCSS("backdrop-filter", "none");
  await expect
    .poll(() =>
      page.locator("#mobileSheetShell").evaluate((node) => {
        const style = globalThis.getComputedStyle(node, "::before");
        return style.backdropFilter || style.webkitBackdropFilter;
      }),
    )
    .toContain("blur(18px)");
  await expect(page.locator(".mobileMapControlGroup")).toHaveCSS("width", "44px");
  await expect(page.locator(".mobileMapControlGroup")).toHaveCSS("height", "92px");
  const location = page.locator(
    "#mobileUserLocationBtn svg[data-phosphor-icon=navigation-arrow]",
  );
  await expect(location.locator('g[transform="rotate(90 128 128)"]')).toHaveCount(1);

  await expect(page.locator("#accountOpenBtn svg[data-phosphor-icon]")).toBeVisible();
  await expect(page.locator("#mobileMapStyleBtn svg[data-phosphor-icon]")).toBeVisible();
  await expect(
    page.locator("#mobileUserLocationBtn svg[data-phosphor-icon=navigation-arrow]"),
  ).toBeVisible();
  await expect(
    page.locator("#mapCheckInBtn svg[data-phosphor-icon=seal-check]"),
  ).toBeVisible();
  for (const file of ["index.html", "service-worker.js"]) {
    const text = await readFile(path.join(dist, file), "utf8");
    if (text.includes("unpkg.com/lucide"))
      throw Error("External icon SDK in production " + file);
  }

  await page.waitForFunction(
    () => Boolean(globalThis.navigator.serviceWorker.controller),
    null,
    {
      timeout: 30000,
    },
  );
  const buildRevision = await page
    .locator('meta[name="renfo-build"]')
    .getAttribute("content");
  if (!/^[0-9a-f]{20}$/.test(buildRevision ?? ""))
    throw new Error("Missing compiled build identifier");
  const buildNumber = (await page.locator('meta[name="renfo-build-number"]').count())
    ? await page.locator('meta[name="renfo-build-number"]').getAttribute("content")
    : null;
  const buildLabel = `Build ${buildNumber ?? buildRevision.slice(0, 10)}`;
  await expect(page.locator("#aboutBrandName + .aboutBuildIdentifier")).toHaveText(
    buildLabel,
  );
  await page.locator("#accountOpenBtn").click();
  await page.locator("#settingsAboutBtn").click();
  await expect(page.locator("#settingsAboutView")).toBeVisible();
  await expect(page.locator("#aboutBrandName + .aboutBuildIdentifier")).toBeVisible();
  await expect(page.locator("#aboutBrandName + .aboutBuildIdentifier")).toHaveAttribute(
    "title",
    buildRevision,
  );
  console.log("Visible About:", buildLabel, buildRevision);
  await page.locator("#settingsAboutBackBtn").click();
  await page.locator("#authCloseBtn").click();
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: /^App theme:/ }).click();
  await page.getByRole("menuitemradio", { name: "Light", exact: true }).click();
  await page.locator("#authCloseBtn").click();
  await expect(page.locator("html")).toHaveAttribute("data-effective-theme", "light");
  await expectNativeLiveLightMaterial("#accountOpenBtn", true);
  await expectSharedSearchFont();
  const expected = fs
    .readdirSync(path.join(dist, "build-assets"))
    .map((name) => "/build-assets/" + name);
  if (!expected.some((entry) => entry.endsWith(".woff2")))
    throw new Error("Shared self-hosted font missing from built assets");
  const available = await page.evaluate(
    async (paths) =>
      Promise.all(paths.map(async (p) => !!(await globalThis.caches.match(p)))),
    expected,
  );
  if (available.some((value) => !value))
    throw new Error(
      "Missing exact bundled offline chunk: " + JSON.stringify({ expected, available }),
    );
  // Recreate the dev custom-domain failure in an actual controlled browser:
  // evict only a synthetic test chunk from Cache Storage, return immutable HTML
  // once under its real URL, then return its exact compiled bytes.
  badCompiledPath = expected.find((entry) => /\/index-[^/]+\.js$/.test(entry));
  if (!badCompiledPath)
    throw new Error("Missing exact compiled entry for recovery proof");
  await page.evaluate(async (entry) => {
    for (const key of await globalThis.caches.keys()) {
      const cache = await globalThis.caches.open(key);
      await cache.delete(entry);
    }
  }, badCompiledPath);
  const recovery = await page.evaluate(async (entry) => {
    const res = await globalThis.fetch(entry);
    const bytes = await res.arrayBuffer();
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return {
      status: res.status,
      mime: res.headers.get("content-type"),
      sha: Array.from(new Uint8Array(digest), (value) =>
        value.toString(16).padStart(2, "0"),
      ).join(""),
      recached: !!(await globalThis.caches.match(entry)),
    };
  }, badCompiledPath);
  const exactSha = createHash("sha256")
    .update(await readFile(path.join(dist, badCompiledPath.slice(1))))
    .digest("hex");
  expect(recovery.status).toBe(200);
  expect(recovery.mime).toBe("application/javascript");
  expect(recovery.sha).toBe(exactSha);
  expect(recovery.recached).toBe(true);
  expect(badCompiledResponses).toBe(2);
  console.log(
    "Compiled wrong-MIME recovery: exactly two requests, exact SHA and Cache Storage restored.",
  );
  badCompiledPath = null;
  // Callback responses are intentionally network-only. No authorization material
  // may be placed in Cache Storage even if the network returned a valid shell.
  const callbackPath = "/auth/callback?code=fictional-offline-test";
  const callbackOnline = await page.evaluate(
    async (url) => ({
      status: (await fetch(url)).status,
      cached: !!(await globalThis.caches.match(url)),
    }),
    callbackPath,
  );
  expect(callbackOnline).toEqual({ status: 200, cached: false });
  // Browser-level offline emulation varies for service-worker network requests
  // across Chromium releases. Close the actual fixture origin and existing
  // sockets as well, so the test cannot accidentally receive live data.
  await new Promise((resolve, reject) => {
    app.close((error) => (error ? reject(error) : resolve()));
    app.closeAllConnections();
  });
  if (app.listening) throw new Error("The fixture origin must be offline");
  const requestsBeforeOffline = requestLog.length;
  await context.setOffline(true);
  const callbackOffline = await page.evaluate(async (url) => {
    try {
      await fetch(url);
      return false;
    } catch {
      return true;
    }
  }, callbackPath);
  expect(callbackOffline).toBe(true);
  await page.reload();
  await expect(page.locator("#accountOpenBtn svg[data-phosphor-icon]")).toBeVisible();
  await expect(page.locator("#mobileMapStyleBtn svg[data-phosphor-icon]")).toHaveCount(1);
  await expect(
    page.locator("#mobileUserLocationBtn svg[data-phosphor-icon=navigation-arrow]"),
  ).toHaveCount(1);
  await expect(
    page.locator("#mapCheckInBtn svg[data-phosphor-icon=seal-check]"),
  ).toHaveCount(1);

  await expect(page.locator("#list .rowTitle")).toHaveCount(2, { timeout: 20000 });
  await expectNativeLiveLightMaterial("#accountOpenBtn", true);
  await expectSharedSearchFont();
  await expect(page.locator("#mobileSheetShell")).toHaveCSS("backdrop-filter", "none");
  await expect
    .poll(() =>
      page.locator("#mobileSheetShell").evaluate((node) => {
        const style = globalThis.getComputedStyle(node, "::before");
        return style.backdropFilter || style.webkitBackdropFilter;
      }),
    )
    .toContain("blur(18px)");
  await expect(page.locator(".mobileMapControlGroup")).toHaveCSS("width", "44px");
  const state = await page.evaluate(async () =>
    (await globalThis.fetch("/api/festivals")).headers.get("X-Renfo-Data-State"),
  );
  if (state !== "stale") throw new Error("Cached feed was not explicitly marked stale");
  await expect(page.locator("#appFeedNotice")).toContainText(/saved|offline/i);
  await expect(page.locator("#appFeedNotice")).toBeVisible();
  await page.goto(origin + "/f/wi-mock-festival-one");
  await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One", {
    timeout: 20000,
  });
  await expect(page.locator("#detailPanel")).toBeVisible();
  await expect(page.locator('meta[name="renfo-build"]')).toHaveAttribute(
    "content",
    buildRevision,
  );
  await expect(page.locator("#aboutBrandName + .aboutBuildIdentifier")).toHaveText(
    buildLabel,
  );
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("html")).toHaveAttribute("data-effective-theme", "light");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
  if (buildNumber)
    await expect(page.locator('meta[name="renfo-build-number"]')).toHaveAttribute(
      "content",
      buildNumber,
    );
  await expectNativeLiveLightMaterial("#detailCloseBtn", false);
  const detailActions = page.getByRole("button", { name: "Open festival actions" });
  await detailActions.click();
  await page.getByRole("menuitem", { name: "Favorite festival", exact: true }).click();
  await expect(
    page.locator("#detailTitle").getByRole("img", { name: "Favorite" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.locator("#detailTitle").getByRole("img", { name: "Favorite" }),
  ).toBeVisible();
  await detailActions.click();
  await page.getByRole("menuitem", { name: "Unfavorite festival", exact: true }).click();
  await expect(
    page.locator("#detailTitle").getByRole("img", { name: "Favorite" }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      globalThis.caches.match("/assets/images/favorite-heart.png").then(Boolean),
    ),
  ).toBe(true);
  await detailActions.click();
  await page.getByRole("menuitem", { name: "Festival Card", exact: true }).click();
  const festivalCard = page.getByRole("dialog", { name: "Festival Card" });
  await expect(festivalCard).toBeVisible();
  const cardImage = festivalCard.getByRole("img", { name: /Festival card for/ });
  await expect(cardImage).toBeVisible({ timeout: 15000 });
  await expect
    .poll(() => cardImage.evaluate((img) => [img.naturalWidth, img.naturalHeight]))
    .toEqual([750, 1050]);
  await expect(festivalCard.getByRole("button", { name: "Download PNG" })).toBeEnabled();
  await festivalCard.getByRole("button", { name: "Close festival card" }).click();
  await expect(festivalCard).toHaveCount(0);
  // The persisted preference, plain native trigger and stock radio menu
  // must remain usable using only the exact offline production assets.
  await page.locator("#detailCloseBtn").click();
  await page.locator("#accountOpenBtn").click();
  await page.locator("#settingsAboutBtn").click();
  await expect(page.locator("#settingsAboutView")).toBeVisible();
  await expect(page.locator("#aboutBrandName + .aboutBuildIdentifier")).toBeVisible();
  await expect(page.locator("#aboutBrandName + .aboutBuildIdentifier")).toHaveAttribute(
    "title",
    buildRevision,
  );
  console.log("Visible About:", buildLabel, buildRevision);
  await page.locator("#settingsAboutBackBtn").click();
  await page.locator("#authCloseBtn").click();
  await page.locator("#accountOpenBtn").click();
  const offlineTheme = page.getByRole("button", { name: "App theme: Light" });
  await offlineTheme.click();
  const offlineMenu = page.getByRole("menu", { name: "App theme" });
  await expect(offlineMenu.getByRole("menuitemradio", { checked: true })).toHaveText(
    "Light",
  );
  await offlineMenu.getByRole("menuitemradio", { name: "Dark", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-effective-theme", "dark");
  await expect(page.getByRole("button", { name: "App theme: Dark" })).toBeVisible();
  await page.locator("#authCloseBtn").click();
  if (policyViolations.length)
    throw new Error("Unexpected policy violation: " + policyViolations.join("; "));
  if (process.env.RENFO_OFFLINE_SCREENSHOT)
    await page.screenshot({ path: process.env.RENFO_OFFLINE_SCREENSHOT });
  if (requestLog.length !== requestsBeforeOffline)
    throw new Error("Offline navigation unexpectedly reached the fixture origin");
  if (requestLog.some(([method]) => method !== "GET"))
    throw new Error("Unexpected mutation");
  console.log(
    "Production bundle, worker registration, " +
      expected.length +
      " exact cached assets (including the self-hosted search font), offline catalog/stale notice and deep link passed; no writes.",
  );
} finally {
  await browser?.close();
  if (app.listening) app.close();
}
