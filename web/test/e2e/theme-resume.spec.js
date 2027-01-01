import { test, expect } from "@playwright/test";
import { assertRenderedStockText } from "./fixtures/stock-visible-text.js";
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
async function chooseTheme(page, preference) {
  await page.getByRole("button", { name: /^App theme:/ }).click();
  await expect(page.getByRole("menu", { name: "App theme" })).toBeVisible();
  await page
    .getByRole("menuitemradio", {
      name: preference[0].toUpperCase() + preference.slice(1),
      exact: true,
    })
    .click();
  await expect(page.getByRole("menu", { name: "App theme" })).toBeHidden();
}
async function selectTheme(page, preference) {
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
  await chooseTheme(page, preference);
  await page.locator("#authCloseBtn").click();
  await expect(page.locator("#authModal")).toBeHidden();
}

test("manual light on a dark device survives a resume and a real back navigation/reload", async ({
  page,
}) => {
  test.setTimeout(45000); // several full document navigations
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
});

test("manual dark on a light device overrides OS changes and survives reload", async ({
  page,
}) => {
  test.setTimeout(45000); // isolate the independent full document reload
  await page.emulateMedia({ colorScheme: "light" });
  await stubMobileApp(page, { standaloneApp: true });
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  // A fresh fixture is in the same System/light state as the prior test's
  // endpoint, without depending on its stored preference or watchdog.
  await expectTheme(page, "system", "light");
  await selectTheme(page, "dark");
  expect(await page.evaluate(() => globalThis.localStorage.getItem("renfo.theme"))).toBe(
    "dark",
  );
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

test("site Light on a dark device reopens a Light theme menu, with keyboard and resume", async ({
  page,
}, info) => {
  test.setTimeout(45000);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1024, height: 720 });
  await stubMobileApp(page, { standaloneApp: true });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  const control = page.getByRole("button", { name: /^App theme:/ });
  const menu = page.getByRole("menu", { name: "App theme" });
  await control.click();
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCSS("color-scheme", "dark");
  await page.getByRole("menuitemradio", { name: "Light", exact: true }).click();
  await expectTheme(page, "light", "light");
  await control.click();
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCSS("color-scheme", "light");
  // A queued scroll from revealing the settings row must reposition rather than dismiss the popup.
  await page
    .locator("#settingsRootView .settingsPageBody")
    .evaluate((node) => node.dispatchEvent(new Event("scroll")));
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute("data-lg-appearance", "light");
  await expect(
    page.getByRole("menuitemradio", { name: "Light", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  await assertRenderedStockText(
    page,
    "[data-lg-menu-popup]:not([inert]) [role=menuitemradio][aria-checked=true]",
    info,
    "light-theme-selected-option",
  );
  await control.evaluate((node) => {
    node.dispatchEvent(
      new globalThis.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    node.closest(".settingsPageBody").dispatchEvent(new Event("scroll"));
  });
  await expect(menu).toBeHidden();
  await expect(page.locator("#authDialog")).toBeVisible();
  await expect(control).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menu).toBeVisible();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  await expectTheme(page, "dark", "dark");
  await chooseTheme(page, "light");
  await control.click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(menu).toBeHidden();
  await control.click();
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCSS("color-scheme", "light");
  await page.evaluate(() =>
    globalThis.window.dispatchEvent(
      new globalThis.PageTransitionEvent("pagehide", { persisted: true }),
    ),
  );
  await expect(menu).toBeHidden();
  await page.evaluate(() =>
    globalThis.window.dispatchEvent(
      new globalThis.PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  await control.click();
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCSS("color-scheme", "light");
  await expect(
    page.getByRole("menuitemradio", { name: "Light", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  await page.locator("#authCloseBtn").click();
  await expect(menu).toBeHidden();
  await expect(page.locator("#authModal")).toBeHidden();
});

test("stock glass appearance stays consistent through theme and page lifecycle", async ({
  page,
}) => {
  test.setTimeout(45000);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1024, height: 720 });
  await stubMobileApp(page, { standaloneApp: true });
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await page.locator("#map").evaluate((n) => {
    n.style.background = "#22ff44";
  });
  async function material(theme) {
    await expect(page.locator("html")).toHaveAttribute("data-effective-theme", theme);
    const controls = page.locator("#headerActions [data-lg-toolbar-item]:visible");
    for (const control of await controls.all()) {
      await expect(control).toHaveAttribute("data-lg-toolbar-item", "");
      const surface = control.locator("xpath=ancestor::*[@data-lg-toolbar][1]");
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
      const state = await surface.evaluate((node) => ({
        appearance: node.getAttribute("data-lg-appearance"),
        oldFace: globalThis.getComputedStyle(node, "::before").backgroundImage,
        oldBorder: globalThis.getComputedStyle(node, "::before").borderImageSource,
      }));
      expect(state.appearance).toBe(theme);
      expect(state.oldFace).toBe("none");
      expect(state.oldBorder).toBe("none");
    }
  }
  await selectTheme(page, "light");
  await expectTheme(page, "light", "light");
  await material("light");
  await page.evaluate(() =>
    globalThis.window.dispatchEvent(
      new globalThis.PageTransitionEvent("pagehide", { persisted: true }),
    ),
  );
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
  await material("light");
  await page.setViewportSize({ width: 720, height: 1024 });
  await material("light");
  await page.setViewportSize({ width: 1024, height: 720 });
  await material("light");
  await selectTheme(page, "dark");
  await expectTheme(page, "dark", "dark");
  await material("dark");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await material("dark");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await material("dark");
});

test("generated controls retain visible pointer and keyboard feedback", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await stubMobileApp(page);
  await page.goto("/");
  const button = page.locator("#accountOpenBtn");
  await expect(button).toBeEnabled();
  const layout = await button.evaluate((node) => [node.offsetWidth, node.offsetHeight]);
  expect(layout).toEqual([36, 36]);
  const bounds = await button.boundingBox();
  await expect(button).toHaveCSS("filter", "none");
  await button.hover();
  if (await page.evaluate(() => globalThis.matchMedia("(hover: hover)").matches)) {
    await expect(button).toHaveAttribute("data-lg-toolbar-item", "");
    await expect(button).toHaveCSS("border-image-source", "none");
  }
  await page.mouse.down();
  await expect(button).toHaveAttribute("data-lg-toolbar-item", "");
  await page.mouse.up();
  await expect(page.locator("#authDialog")).toBeVisible();
  await page.locator("#authCloseBtn").click();
  await page.mouse.move(0, 0);
  await expect(button).toHaveCSS("filter", "none");
  // The stock whole-toolbar press spring briefly transforms the real button.
  // Preserve exact native layout and verify the rendered target naturally
  // returns to its original geometry before testing the keyboard hit again.
  expect(await button.evaluate((node) => [node.offsetWidth, node.offsetHeight])).toEqual(
    layout,
  );
  await expect
    .poll(async () => {
      const after = await button.boundingBox();
      return Math.max(
        Math.abs(after.width - bounds.width),
        Math.abs(after.height - bounds.height),
      );
    })
    .toBeLessThanOrEqual(0.1);
  expect(
    await button.evaluate((node) => {
      const r = node.getBoundingClientRect();
      return node.contains(
        globalThis.document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
      );
    }),
  ).toBe(true);
  await button.focus();
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#authDialog")).toBeVisible();
});

test("stock panel controls never block navigation while worker starts", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = globalThis.HTMLCanvasElement.prototype.getContext;
    globalThis.__fixtureGlassRequests = 0;
    globalThis.HTMLCanvasElement.prototype.getContext = function (type, options) {
      if (type === "webgl2") globalThis.__fixtureGlassRequests++;
      return original.call(this, type, options);
    };
  });
  await stubMobileApp(page);
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
  await chooseTheme(page, "light");
  await page.locator("#authCloseBtn").click();
  await page.locator("[data-renfo-control=optionsBtn]").click();
  await expect(page.locator("[data-renfo-menu=optionsMenu]:not([inert])")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-renfo-menu=optionsMenu]:not([inert])")).toBeHidden();
  expect(await page.evaluate(() => globalThis.__fixtureGlassRequests)).toBe(0);
  await expect(page.locator("#accountOpenBtn")).toHaveAttribute(
    "data-lg-toolbar-item",
    "",
  );
  await expectTheme(page, "light", "light");
});

test("forced colors use an opaque accessible panel material without losing focus", async ({
  page,
}, info) => {
  test.setTimeout(60000);
  // Fictional fixture only: the tracking action is allowed to change mock
  // MapKit state, never to access the user's location.
  await page.addInitScript(() => {
    const denied = { code: 1, message: "Synthetic location denial" };
    Object.defineProperty(globalThis.Navigator.prototype, "geolocation", {
      configurable: true,
      get: () => ({
        getCurrentPosition: (_success, failure) =>
          globalThis.queueMicrotask(() => failure?.(denied)),
        watchPosition: (_success, failure) => {
          globalThis.queueMicrotask(() => failure?.(denied));
          return 1;
        },
        clearWatch: () => {},
      }),
    });
  });
  await stubMobileApp(page);
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  const supported = await page.evaluate(
    () => globalThis.matchMedia("(forced-colors: active)").matches,
  );
  if (supported) {
    // The stock fallback may retain a computed blur declaration behind its
    // forced-colors opaque system face (not visible). Verify actual opaque
    // Canvas/CanvasText paint and hidden optics instead of dictating its CSS.
    for (const selector of [
      "#accountOpenBtn",
      "[data-renfo-control=optionsBtn]",
      "#mapCheckInBtn",
      "#mobileMapStyleBtn",
      "[data-lg-field=search]",
    ]) {
      const control = page.locator(selector);
      await expect(control).toBeVisible();
      if (selector !== "[data-lg-field=search]") {
        expect(
          await control.evaluate((node) => {
            const r = node.getBoundingClientRect();
            return node.contains(
              globalThis.document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            );
          }),
        ).toBe(true);
      }
      const liveMap = selector === "#mapCheckInBtn" || selector === "#mobileMapStyleBtn";
      if (liveMap) await expect(control).toHaveAttribute("data-gk-live-item", "");
      const surface =
        selector === "[data-lg-field=search]"
          ? control
          : liveMap
            ? control.locator("xpath=ancestor::*[@data-gk-live-toolbar][1]")
            : control.locator("xpath=ancestor::*[@data-lg-toolbar][1]");
      if (liveMap) {
        await expect(surface).toHaveAttribute("data-gk-live-glass", "");
        await expect(surface.locator("[data-lg-canvas]")).toHaveCount(0);
      }
      const paint = await surface.evaluate((node) => {
        const style = globalThis.getComputedStyle(node);
        const canvas = globalThis.document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext("2d");
        const parse = (value) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = value;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data];
        };
        const fg = parse(style.color),
          bg = parse(style.backgroundColor);
        const lum = (rgb) =>
          rgb.slice(0, 3).reduce((sum, c, i) => {
            const x = c / 255;
            return (
              sum +
              [0.2126, 0.7152, 0.0722][i] *
                (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
            );
          }, 0);
        return {
          fg,
          bg,
          expectedBg: parse("Canvas"),
          expectedFg: parse("CanvasText"),
          contrast:
            (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05),
          filter: style.backdropFilter,
          canvases: [...node.querySelectorAll("[data-lg-canvas]")].map(
            (c) => globalThis.getComputedStyle(c).visibility,
          ),
        };
      });
      const frame = await surface.screenshot({ animations: "disabled" });
      const matched = await page.evaluate(
        async ({ png, bg }) => {
          const image = new globalThis.Image();
          image.src = "data:image/png;base64," + png;
          await image.decode();
          const canvas = globalThis.document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(image, 0, 0);
          const { data } = ctx.getImageData(0, 0, image.width, image.height);
          let match = 0,
            count = 0;
          for (let y = Math.ceil(image.height * 0.25); y < image.height * 0.75; y++)
            for (let x = Math.ceil(image.width * 0.25); x < image.width * 0.75; x++) {
              const i = (y * image.width + x) * 4;
              if (bg.slice(0, 3).every((v, c) => Math.abs(v - data[i + c]) <= 3)) match++;
              count++;
            }
          return match / count;
        },
        { png: frame.toString("base64"), bg: paint.bg },
      );
      await info.attach("forced-colors-" + selector.replaceAll(/[^a-zA-Z0-9]+/g, "-"), {
        body: frame,
        contentType: "image/png",
      });
      console.log("STOCK_FORCED_COLORS", JSON.stringify({ selector, paint, matched }));
      expect(paint.bg).toEqual(paint.expectedBg);
      expect(paint.bg[3]).toBe(255);
      expect(paint.fg).toEqual(paint.expectedFg);
      expect(paint.contrast).toBeGreaterThanOrEqual(4.5);
      expect(paint.canvases.every((v) => v === "hidden")).toBe(true);
      expect(matched, selector + " actual opaque system face pixels").toBeGreaterThan(
        0.3,
      );
    }
    const location = page.locator("#mobileUserLocationBtn");
    await location.click();
    await expect(location).toHaveAttribute("aria-pressed", "true");
    const readPressedColors = () =>
      location.evaluate((node) => {
        const c = globalThis.document.createElement("canvas"),
          ctx = c.getContext("2d");
        const parse = (v) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = v;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data];
        };
        const style = globalThis.getComputedStyle(node);
        const actual = [parse(style.backgroundColor), parse(style.color)];
        const expected = [parse("Highlight"), parse("HighlightText")];
        const canvas = parse("Canvas");
        const alpha = expected[0][3] / 255;
        const composed = expected[0]
          .slice(0, 3)
          .map((v, i) => Math.round(v * alpha + canvas[i] * (1 - alpha)));
        const l = (rgb) =>
          rgb.slice(0, 3).reduce((sum, v, i) => {
            const c = v / 255;
            return (
              sum +
              [0.2126, 0.7152, 0.0722][i] *
                (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
            );
          }, 0);
        const fg = l(expected[1]),
          bg = l(composed);
        return {
          actual,
          expected,
          composed,
          contrast: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
        };
      });
    // Live Glass keeps its native short background transition. Verify the
    // real settled system color, not a transient transparent press frame.
    await expect
      .poll(async () => {
        const colors = await readPressedColors();
        return JSON.stringify(colors.actual) === JSON.stringify(colors.expected);
      })
      .toBe(true);
    const pressedColors = await readPressedColors();
    expect(pressedColors.actual).toEqual(pressedColors.expected);
    // Actual location tracking is an icon-only semantic control. Respect the
    // OS-supplied Highlight/HighlightText palette and the established WCAG
    // non-text contrast minimum (3:1), not the 4.5:1 ordinary-text minimum.
    expect(await location.evaluate((node) => node.textContent.trim())).toBe("");
    await expect(location).toHaveAccessibleName("Toggle user location tracking");
    expect(pressedColors.contrast).toBeGreaterThanOrEqual(3);
    const pressedFrame = await location.screenshot({ animations: "disabled" });
    const pressedMatch = await page.evaluate(
      async ({ png, color }) => {
        const image = new globalThis.Image();
        image.src = "data:image/png;base64," + png;
        await image.decode();
        const c = globalThis.document.createElement("canvas");
        c.width = image.width;
        c.height = image.height;
        const ctx = c.getContext("2d");
        ctx.drawImage(image, 0, 0);
        const data = ctx.getImageData(0, 0, c.width, c.height).data;
        let matched = 0,
          count = 0;
        for (let y = Math.ceil(c.height * 0.25); y < c.height * 0.75; y++)
          for (let x = Math.ceil(c.width * 0.25); x < c.width * 0.75; x++) {
            const index = (y * c.width + x) * 4;
            if (color.every((v, i) => Math.abs(v - data[index + i]) <= 4)) matched++;
            count++;
          }
        return matched / count;
      },
      { png: pressedFrame.toString("base64"), color: pressedColors.composed },
    );
    await info.attach("forced-colors-pressed-location", {
      body: pressedFrame,
      contentType: "image/png",
    });
    console.log(
      "STOCK_FORCED_COLORS_PRESSED",
      JSON.stringify({ ...pressedColors, matched: pressedMatch }),
    );
    expect(pressedMatch).toBeGreaterThan(0.3);
    await location.click();
    await expect(location).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("[data-renfo-control=optionsBtn]")).toHaveCSS(
      "border-image-source",
      "none",
    );
    expect(
      await page
        .locator("[data-renfo-control=optionsBtn]")
        .evaluate((n) => globalThis.getComputedStyle(n, "::before").content),
    ).toBe("none");
  }
  const search = page.getByRole("searchbox", { name: "Search festivals" });
  await search.focus();
  await expect(search).toBeFocused();
  await search.fill("Mock Festival One");
  await expect(page.locator("#list .rowTitle")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toHaveValue("");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await search.blur();
  await page.locator("#accountOpenBtn").focus();
  await expect(page.locator("#accountOpenBtn")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#authDialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#authModal")).toBeHidden();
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
    await expect(page.locator("[data-renfo-control=optionsBtn]")).toBeDisabled();
    await expect(page.locator("#accountOpenBtn")).toHaveAttribute(
      "data-lg-toolbar-item",
      "",
    );
  } finally {
    release();
  }
  await expect(page.locator("#accountOpenBtn")).toBeEnabled();
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
});

for (const width of [390, 1024]) {
  test(`Theme uses a plain inline double-chevron value and stock glass radio popup at ${width}px`, async ({
    page,
  }, info) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width, height: 844 });
    await stubMobileApp(page, { standaloneApp: true });
    await page.goto("/");
    await expect(page.locator("#list .rowTitle")).toHaveCount(2);
    const control = page.getByRole("button", { name: /^App theme:/ });
    const row = page.locator("#settingsThemeRow");
    const menu = page.getByRole("menu", { name: "App theme" });
    await page.locator("#accountOpenBtn").click();
    await expect(row).toBeVisible();
    for (const scheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: scheme });
      await expect(control).toHaveText("System");
      await expect(control).not.toHaveAttribute("data-panel-material");
      await expect(
        control.locator("[data-glasskit-inline-picker-chevron] path"),
      ).toHaveAttribute("d", "M7.5 9.5L12 5L16.5 9.5M7.5 14.5L12 19L16.5 14.5");
      const appearance = await control.evaluate((node) => {
        const css = globalThis.getComputedStyle(node);
        const before = globalThis.getComputedStyle(node, "::before");
        const after = globalThis.getComputedStyle(node, "::after");
        const box = node.getBoundingClientRect();
        const rowNode = node.closest("#settingsThemeRow");
        const rowBox = rowNode.getBoundingClientRect();
        return {
          background: css.backgroundColor,
          shadow: css.boxShadow,
          borderImage: css.borderImageSource,
          before: before.content,
          after: after.content,
          rowHeight: rowBox.height,
          adjacentRowHeight: rowNode.nextElementSibling.getBoundingClientRect().height,
          border: css.borderWidth,
          padding: css.padding,
          optics:
            node.matches("[data-lg-button],[data-lg-select-trigger],[data-lg-surface]") ||
            Boolean(node.querySelector("[data-lg-canvas],[data-lg-surface]")),
          triggerHeight: box.height,
          triggerWidth: box.width,
          rightInset: rowBox.right - box.right,
          rowPadding: Number.parseFloat(
            globalThis.getComputedStyle(rowNode).paddingRight,
          ),
        };
      });
      await expect(control).toHaveAttribute("data-glasskit-inline-picker-trigger", "");
      expect(appearance.borderImage).toBe("none");
      expect(appearance.before).toBe("none");
      expect(appearance.after).toBe("none");
      expect(appearance.background).toBe("rgba(0, 0, 0, 0)");
      expect(appearance.shadow).toBe("none");
      expect(appearance.border).toBe("0px");
      expect(appearance.padding).toBe("0px");
      expect(appearance.optics).toBe(false);
      expect(appearance.rowHeight).toBeGreaterThanOrEqual(44);
      expect(appearance.rowHeight).toBeCloseTo(appearance.adjacentRowHeight, 1);
      expect(appearance.triggerHeight).toBeGreaterThanOrEqual(24);
      expect(appearance.triggerHeight).toBeLessThan(36);
      expect(appearance.triggerWidth).toBeGreaterThanOrEqual(44);
      expect(appearance.triggerWidth).toBeLessThan(112);
      await expect(control).toHaveAccessibleName("App theme: System");
      await expect(control).toHaveAttribute("aria-haspopup", "menu");
      expect(appearance.rightInset).toBeCloseTo(appearance.rowPadding, 0);
      await control.evaluate((node) => node.blur());
      await row.screenshot({
        path: info.outputPath("inline-theme-" + width + "-" + scheme + ".png"),
        animations: "disabled",
      });
      if (width === 390)
        await assertRenderedStockText(
          page,
          "[data-glasskit-inline-picker-trigger] [data-glasskit-inline-picker-value]",
          info,
          `compact-theme-trigger-${scheme}`,
        );
      await row.getByText("Theme", { exact: true }).click();
      await expect(menu).toBeVisible();
      await expect(menu).toHaveCSS("color-scheme", scheme);
      await expect(menu).toHaveAttribute("data-lg-menu-popup", "");
      await expect(menu).toHaveAttribute("data-lg-surface");
      expect(await menu.evaluate((node) => Boolean(node.closest("#authDialog")))).toBe(
        true,
      );
      await expect
        .poll(
          () =>
            menu.evaluate(
              (node) =>
                node.hasAttribute("data-lg-entered") ||
                node.hasAttribute("data-lg-fallback"),
            ),
          { timeout: 20000 },
        )
        .toBe(true);
      await expect(menu.getByRole("menuitemradio")).toHaveCount(3);
      const checked = menu.getByRole("menuitemradio", { checked: true });
      await expect(checked).toHaveCount(1);
      await expect(checked).toHaveAccessibleName("System");
      const mark = await checked.evaluate((node) => {
        const check = node.querySelector("[data-lg-menu-check]").getBoundingClientRect();
        const label = node.querySelector("[data-lg-menu-label]").getBoundingClientRect();
        return {
          leading: check.right < label.left,
          trailing: Boolean(node.querySelector("[data-lg-select-check]")),
          rowHeight: node.offsetHeight,
        };
      });
      expect(mark).toEqual({ leading: true, trailing: false, rowHeight: 36 });
      await expect
        .poll(() =>
          menu.evaluate((node) => node.contains(globalThis.document.activeElement)),
        )
        .toBe(true);
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(control).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(menu).toBeVisible();
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await expect(control).toHaveText("Dark");
      await expect(control).toHaveAccessibleName("App theme: Dark");
      await expectTheme(page, "dark", "dark");
      const rowAfter = await row.boundingBox();
      expect(rowAfter.height).toBeCloseTo(appearance.rowHeight, 1);
      await chooseTheme(page, "system");
      await expectTheme(page, "system", scheme);
    }
    await page.locator("#authCloseBtn").click();
    await expect(page.locator("#authModal")).toBeHidden();
  });
}

test("stock settings close has no legacy optical layers and preserves keyboard dismissal", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await stubMobileApp(page);
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
  const control = page.locator("#authCloseBtn");
  await expect(control).toHaveAttribute("data-lg-toolbar-item", "");
  const surface = control.locator("xpath=ancestor::*[@data-lg-toolbar][1]");
  await expect
    .poll(
      () =>
        surface.evaluate(
          (node) =>
            node.hasAttribute("data-lg-entered") || node.hasAttribute("data-lg-fallback"),
        ),
      { timeout: 20000 },
    )
    .toBe(true);
  expect(
    await control.evaluate(
      (node) => globalThis.getComputedStyle(node, "::before").backgroundImage,
    ),
  ).toBe("none");
  expect(
    await control.evaluate(
      (node) => globalThis.getComputedStyle(node, "::before").borderImageSource,
    ),
  ).toBe("none");
  await page.getByRole("button", { name: /^App theme:/ }).click();
  await expect(page.getByRole("menu", { name: "App theme" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu", { name: "App theme" })).toBeHidden();
  await page.locator("#authCloseBtn").click();
  await expect(page.locator("#authModal")).toBeHidden();
});

// A 1280px desktop at 200% browser zoom has an effective 640px layout
// viewport. Verify the actual responsive settings and native input there,
// without pretending this emulation is a physical phone pinch gesture.
test("compact Theme selector reflows at 200% desktop-equivalent viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 844 });
  await stubMobileApp(page);
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await page.locator("#accountOpenBtn").click();
  const row = page.locator("#settingsThemeRow");
  const trigger = page.getByRole("button", { name: /^App theme:/ });
  await expect(row).toBeVisible();
  await row.scrollIntoViewIfNeeded();
  const geometry = await row.evaluate((node) => {
    const doc = globalThis.document;
    const rect = (e) => {
      const b = e.getBoundingClientRect();
      return {
        left: b.left,
        right: b.right,
        top: b.top,
        bottom: b.bottom,
        width: b.width,
        height: b.height,
      };
    };
    const parts = [
      ".settingsRowIcon",
      ".settingsRowLabel",
      "[data-glasskit-inline-picker-trigger]",
      "[data-glasskit-inline-picker-value]",
      "[data-glasskit-inline-picker-chevron]",
    ].map((selector) => ({ selector, ...rect(node.querySelector(selector)) }));
    return {
      row: rect(node),
      parts,
      documentWidth: doc.documentElement.scrollWidth,
      viewport: globalThis.innerWidth,
      rowScrollWidth: node.scrollWidth,
      rowClientWidth: node.clientWidth,
      optics: [...node.querySelectorAll("[data-lg-canvas]")].map((canvas) => ({
        ...rect(canvas),
        pointerEvents: globalThis.getComputedStyle(canvas).pointerEvents,
        hidden: canvas.getAttribute("aria-hidden"),
      })),
    };
  });
  console.log("COMPACT_THEME_REFLOW", JSON.stringify(geometry));
  expect(geometry.documentWidth).toBeLessThanOrEqual(geometry.viewport + 1);
  // The inline trigger has no glass canvas. Verify actual value, glyph,
  // native button and row remain inside the layout without horizontal scroll.
  for (const part of geometry.parts) {
    expect(part.width).toBeGreaterThan(0);
    expect(part.height).toBeGreaterThan(0);
    expect(part.left).toBeGreaterThanOrEqual(geometry.row.left - 1);
    expect(part.right).toBeLessThanOrEqual(geometry.row.right + 1);
    expect(part.top).toBeGreaterThanOrEqual(geometry.row.top - 1);
    expect(part.bottom).toBeLessThanOrEqual(geometry.row.bottom + 1);
  }
  expect(geometry.optics).toHaveLength(0);
  await row.getByText("Theme", { exact: true }).click();
  await expect(page.getByRole("menu", { name: "App theme" })).toBeVisible();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveText("Dark");
  await expectTheme(page, "dark", "dark");
  await page.locator("#authCloseBtn").click();
  await expect(page.locator("#authModal")).toBeHidden();
});
