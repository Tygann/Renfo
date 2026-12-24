import { test, expect } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

async function expectTheme(page, preference, effective) {
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", preference);
  await expect(html).toHaveAttribute("data-effective-theme", effective);
  await expect(html).toHaveCSS("color-scheme", effective);
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
    "content",
    effective,
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    effective === "dark" ? "#343434" : "#f1f1f1",
  );
  const panel = await page
    .locator("#listPanel")
    .evaluate((n) =>
      globalThis.getComputedStyle(n).getPropertyValue("--panel-bg").trim(),
    );
  expect(panel).toBe(
    effective === "dark" ? "rgba(30, 30, 30, 0.78)" : "rgba(255, 255, 255, 0.88)",
  );
}
async function selectTheme(page, preference) {
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
  await page.locator("#themeSelect").selectOption(preference);
  await page.locator("#authCloseBtn").click();
  await expect(page.locator("#authModal")).toBeHidden();
}

test("manual light on a dark device survives a resume and a real back navigation/reload", async ({
  page,
}) => {
  test.setTimeout(45000); // several full document navigations plus real renderer startup
  await page.emulateMedia({ colorScheme: "dark" });
  await stubMobileApp(page, { standaloneApp: true });
  await page.route("**/theme-fixture-away", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Other page</title><p>Other page</p>",
    }),
  );
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await selectTheme(page, "light");
  expect(await page.evaluate(() => globalThis.localStorage.getItem("renfo.theme"))).toBe(
    "light",
  );
  // Real navigation invokes lifecycle events. BFCache availability is engine-dependent.
  await page.goto("/theme-fixture-away");
  await page.goBack();
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await expectTheme(page, "light", "light");
  // Model a restored stale document paint snapshot separately from storage; the
  // resume hook must reapply the authoritative existing preference, not OS theme.
  await page.evaluate(() => {
    const root = globalThis.document.documentElement;
    root.dataset.theme = "system";
    root.dataset.effectiveTheme = "dark";
    root.style.colorScheme = "dark";
    globalThis.window.dispatchEvent(
      new globalThis.PageTransitionEvent("pageshow", { persisted: true }),
    );
  });
  await expectTheme(page, "light", "light");
  await page.reload();
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await expectTheme(page, "light", "light");
  await selectTheme(page, "system");
  await expectTheme(page, "system", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expectTheme(page, "system", "light");
  await selectTheme(page, "dark");
  await expectTheme(page, "dark", "dark");
  await page.emulateMedia({ colorScheme: "dark" });
  await expectTheme(page, "dark", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expectTheme(page, "dark", "dark");
  await page.reload();
  await expectTheme(page, "dark", "dark");
});

test("saved manual theme is applied before the React application starts", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await stubMobileApp(page);
  await page.addInitScript(() => globalThis.localStorage.setItem("renfo.theme", "light"));
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/src/react-entry.tsx", async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.locator("html")).toHaveAttribute("data-effective-theme", "light");
    await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
  } finally {
    release();
  }
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await expectTheme(page, "light", "light");
});

test("accepted glass surfaces stay neutral and are recreated on actual page lifecycle events", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1024, height: 720 });
  await stubMobileApp(page, { standaloneApp: true });
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  // Brightly colored map fixture stands in for the real MapKit surface. The
  // actual original renderer must never sample this from the panel controls.
  await page.locator("#map").evaluate((n) => {
    n.style.background = "#22ff44";
  });
  const toolbar = page.locator("#headerActions .toolbarButton:visible");
  async function glassTone(expected) {
    await expect(page.locator("html")).toHaveAttribute(
      "data-renfo-glass",
      /^(supported|unavailable|slow-start|slow-frame)$/,
      { timeout: 30000 },
    );
    const mode = await page.locator("html").getAttribute("data-renfo-glass");
    if (mode !== "supported") {
      // Browser declined the context or its measured budget: native rendering
      // is intentional, not a silent failure. Exercise the same lifecycle.
      await expect(page.locator("#headerActions canvas")).toHaveCount(0);
      await expect(page.locator("#optionsBtn")).toBeVisible();
      await expect(page.locator("#accountOpenBtn")).toBeVisible();
      return;
    }
    const hosts = await toolbar.all();
    for (const host of hosts) {
      await expect
        .poll(
          async () =>
            (await host.getAttribute("data-glass-ready")) !== null ||
            (await page.locator("html").getAttribute("data-renfo-glass")) !== "supported",
          { timeout: 30000 },
        )
        .toBe(true);
      const currentMode = await page.locator("html").getAttribute("data-renfo-glass");
      if (currentMode !== "supported") {
        await expect(page.locator("#headerActions canvas")).toHaveCount(0);
        return;
      }
      await expect(host).toHaveAttribute("data-glass-ready", "", { timeout: 30000 });
      await expect(host).toHaveAttribute("data-glass-tone", expected, { timeout: 30000 });
      const face = await host.evaluate((n) => {
        const c = n.querySelector("canvas");
        const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        const pixels = [];
        for (let y = Math.floor(c.height * 0.4); y < Math.ceil(c.height * 0.6); y++)
          for (let x = Math.floor(c.width * 0.4); x < Math.ceil(c.width * 0.6); x++) {
            const i = (y * c.width + x) * 4;
            if (data[i + 3] > 230) pixels.push([data[i], data[i + 1], data[i + 2]]);
          }
        if (!pixels.length) return null;
        return [0, 1, 2].map(
          (k) =>
            pixels.map((p) => p[k]).sort((a, b) => a - b)[Math.floor(pixels.length / 2)],
        );
      });
      expect(face).not.toBeNull();
      expect(Math.max(...face) - Math.min(...face)).toBeLessThanOrEqual(22);
      expect(await host.evaluate((n) => globalThis.getComputedStyle(n).boxShadow)).toBe(
        "none",
      );
    }
  }
  await selectTheme(page, "light");
  await expectTheme(page, "light", "light");
  await glassTone("light");
  // These events are emitted by Safari when the document is backgrounded/restored.
  await page.evaluate(() =>
    globalThis.window.dispatchEvent(
      new globalThis.PageTransitionEvent("pagehide", { persisted: true }),
    ),
  );
  await expect(page.locator("#headerActions canvas")).toHaveCount(0);
  await page.evaluate(() => {
    const root = globalThis.document.documentElement;
    root.dataset.theme = "system";
    root.dataset.effectiveTheme = "dark";
    root.style.colorScheme = "dark";
    globalThis.window.dispatchEvent(
      new globalThis.PageTransitionEvent("pageshow", { persisted: true }),
    );
  });
  await expectTheme(page, "light", "light");
  await glassTone("light");
  await page.setViewportSize({ width: 720, height: 1024 });
  await glassTone("light");
  await page.setViewportSize({ width: 1024, height: 720 });
  await glassTone("light");
  await selectTheme(page, "dark");
  await expectTheme(page, "dark", "dark");
  await glassTone("dark");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("#headerActions canvas")).toHaveCount(0);
  await expectTheme(page, "dark", "dark");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await glassTone("dark");
});

test("optional glass chunk failures never remove the native toolbar or navigation", async ({
  page,
}) => {
  await stubMobileApp(page);
  await page.route("**/src/ui/glass/vendor-bridge.js*", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await expect(page.locator("#optionsBtn")).toBeVisible();
  await page.locator("#optionsBtn").click();
  await expect(page.locator("#optionsMenu")).toBeVisible();
  await page.keyboard.press("Escape");
  await selectTheme(page, "light");
  await expectTheme(page, "light", "light");
});

test("a declined low-performance WebGL context is probed once and leaves native controls usable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = globalThis.HTMLCanvasElement.prototype.getContext;
    globalThis.__fixtureGlassRequests = [];
    globalThis.HTMLCanvasElement.prototype.getContext = function (type, options) {
      if (type === "webgl2") {
        globalThis.__fixtureGlassRequests.push(options);
        return null;
      }
      return original.call(this, type, options);
    };
  });
  await stubMobileApp(page);
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await expect
    .poll(() => page.evaluate(() => globalThis.__fixtureGlassRequests.length))
    .toBe(1);
  expect(
    await page.evaluate(
      () => globalThis.__fixtureGlassRequests[0].failIfMajorPerformanceCaveat,
    ),
  ).toBe(true);
  await expect(page.locator("#headerActions canvas")).toHaveCount(0);
  await selectTheme(page, "dark");
  await expectTheme(page, "dark", "dark");
  await page.locator("#optionsBtn").click();
  await expect(page.locator("#optionsMenu")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => globalThis.__fixtureGlassRequests.length)).toBe(1);
});

test("an explicitly software-only renderer declines before any shader compilation", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = globalThis.HTMLCanvasElement.prototype.getContext;
    globalThis.__fixtureSoftware = { requests: 0, shaderAttempts: 0 };
    globalThis.HTMLCanvasElement.prototype.getContext = function (type, options) {
      if (type === "webgl2") {
        globalThis.__fixtureSoftware.requests++;
        return {
          RENDERER: 7937,
          getExtension(name) {
            return name === "WEBGL_debug_renderer_info"
              ? { UNMASKED_RENDERER_WEBGL: 37446 }
              : null;
          },
          getParameter() {
            return "ANGLE (Google, Vulkan, SwiftShader Device (CPU))";
          },
          createShader() {
            globalThis.__fixtureSoftware.shaderAttempts++;
            throw Error("software renderer must decline before shader creation");
          },
        };
      }
      return original.call(this, type, options);
    };
  });
  await stubMobileApp(page);
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await expect(page.locator("html")).toHaveAttribute("data-renfo-glass", "unavailable");
  expect(await page.evaluate(() => globalThis.__fixtureSoftware)).toEqual({
    requests: 1,
    shaderAttempts: 0,
  });
  await expect(page.locator("#headerActions canvas")).toHaveCount(0);
  await page.locator("#optionsBtn").click();
  await expect(page.locator("#optionsMenu")).toBeVisible();
});

test("initial toolbar cannot lose user taps while the controller module is still loading", async ({
  page,
}) => {
  await stubMobileApp(page);
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/src/main.js*", async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#accountOpenBtn")).toBeVisible();
    await expect(page.locator("#accountOpenBtn")).toBeDisabled();
    await expect(page.locator("#optionsBtn")).toBeDisabled();
    await expect(page.locator("#headerActions canvas")).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.locator("#accountOpenBtn")).toBeEnabled();
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
});
