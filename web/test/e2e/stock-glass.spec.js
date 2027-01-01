import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
import { assertRenderedStockText } from "./fixtures/stock-visible-text.js";

async function assertContextGeometry(control) {
  const size = await control.evaluate((node) =>
    node.closest("[data-renfo-menu-trigger-toolbar]") ||
    globalThis.matchMedia("(pointer: coarse), (max-width: 640px)").matches
      ? 44
      : 36,
  );
  // Contextual stock item layout is 44px touch or 36px mouse desktop. The original press spring can report a
  // fractional transformed paint rect while releasing; verify that it settles.
  await expect(control).toHaveCSS("height", `${size}px`);
  expect(await control.evaluate((node) => [node.offsetWidth, node.offsetHeight])).toEqual(
    [size, size],
  );
  await expect
    .poll(async () => {
      const rect = await control.boundingBox();
      return Math.max(Math.abs(rect.width - size), Math.abs(rect.height - size));
    })
    .toBeLessThanOrEqual(0.1);
}

async function assertStock(page, selector, attribute) {
  const button = page.locator(selector);
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute(attribute, "");
  const control = button.locator("xpath=ancestor::*[@data-lg-toolbar][1]");
  const observed = await control.evaluate((node) => ({
    oldFace: globalThis.getComputedStyle(node, "::before").backgroundImage,
    oldBorder: globalThis.getComputedStyle(node, "::before").borderImageSource,
    depth: globalThis.getComputedStyle(node).boxShadow,
    sheen: globalThis.getComputedStyle(node, "::before").boxShadow,
    mask:
      globalThis.getComputedStyle(node, "::before").maskImage ||
      globalThis.getComputedStyle(node, "::before").webkitMaskImage,
    fit: node.getBoundingClientRect().width > 0,
  }));
  // The shared soft native depth replaces the individually outlined cap.
  // Keep an actual inset/outer paint recipe, without a masked border.
  expect(observed.oldFace).toBe("none");
  expect(observed.depth).toMatch(/0px 3px 9px/);
  expect(observed.depth).not.toContain("inset");
  expect(observed.sheen).toMatch(/inset.*inset/);
  expect(observed.mask).toContain("linear-gradient");
  await expect(control).toHaveCSS("backdrop-filter", /blur\(10px\)/);
  expect(observed.oldBorder).toBe("none");
  expect(observed.fit).toBe(true);
  await expect
    .poll(
      () =>
        control.evaluate(
          (node) =>
            node.hasAttribute("data-lg-entered") || node.hasAttribute("data-lg-fallback"),
        ),
      { timeout: 20000 },
    )
    .toBe(true);
  const canvas = control.locator(":scope > [data-lg-canvas]");
  if ((await control.getAttribute("data-lg-entered")) !== null) {
    await expect(control).not.toHaveAttribute("data-lg-fallback");
    await expect(canvas).toHaveCount(1);
    await expect(canvas).toHaveCSS("visibility", "hidden");
    await expect(canvas).toHaveCSS("pointer-events", "none");
  } else {
    // Moerat's explicit no-worker fallback has no canvas at all; the
    // verified Live Glass face above is still the real rendered control.
    await expect(control).toHaveAttribute("data-lg-fallback", "");
    await expect(canvas).toHaveCount(0);
  }
}

test("actual header controls use stock glass and retain menu, settings, and theme behavior", async ({
  page,
}, info) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await stubMobileApp(page);
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
  await expect(
    page.locator("#settingsThemeRow svg[data-phosphor-icon=circle-half]"),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("Phosphor-Settings-dark.png"),
    animations: "disabled",
  });
  await page.getByRole("button", { name: /^App theme:/ }).click();
  await page.getByRole("menuitemradio", { name: "Light", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-effective-theme", "light");
  await assertStock(page, "#authCloseBtn", "data-lg-toolbar-item");
  await page.locator("#authCloseBtn").click();
  await assertStock(page, "#accountOpenBtn", "data-lg-toolbar-item");
  await assertStock(page, "[data-renfo-control=optionsBtn]", "data-lg-toolbar-item");
  for (const selector of ["#accountOpenBtn", "[data-renfo-control=optionsBtn]"]) {
    const control = page.locator(selector);
    await assertContextGeometry(control);
  }
  await expect(
    page.locator("[data-renfo-control=optionsBtn] svg[data-phosphor-icon=dots-three]"),
  ).toBeVisible();
  await expect(
    page.locator("#accountOpenBtn svg[data-phosphor-icon=user-circle]"),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("Phosphor-Header-light.png"),
    animations: "disabled",
  });
  await page.locator("[data-renfo-control=optionsBtn]").click();
  await expect(page.locator("[data-renfo-menu=optionsMenu]:not([inert])")).toBeVisible();
  await expect(
    page
      .locator("[data-renfo-menu=optionsMenu]:not([inert]) svg[data-phosphor-icon]")
      .first(),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("Phosphor-Menu-light.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-renfo-menu=optionsMenu]:not([inert])")).toBeHidden();
  await page.locator("#accountOpenBtn").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#authDialog")).toBeVisible();
});

test("actual map uses live backdrop toolbar and standalone button, no map registration", async ({
  page,
}) => {
  // A synthetic provider verifies selected location state without granting device location.
  await page.addInitScript(() => {
    const position = {
      coords: { latitude: 45.1977, longitude: -93.3872 },
      timestamp: Date.now(),
    };
    Object.defineProperty(globalThis.Navigator.prototype, "permissions", {
      configurable: true,
      get: () => ({ query: async () => ({ state: "granted" }) }),
    });
    Object.defineProperty(globalThis.Navigator.prototype, "geolocation", {
      configurable: true,
      get: () => ({
        getCurrentPosition: (success) =>
          globalThis.setTimeout(() => success(position), 0),
        watchPosition: (success) => {
          globalThis.setTimeout(() => success(position), 0);
          return 1;
        },
        clearWatch: () => {},
      }),
    });
  });
  await stubMobileApp(page);
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  const checkIn = page.locator("#mapCheckInBtn");
  await expect(checkIn).toHaveAttribute("data-gk-live-item", "");
  await assertContextGeometry(checkIn);
  await expect(checkIn.locator("xpath=ancestor::*[@data-gk-live-toolbar][1]")).toHaveCSS(
    "backdrop-filter",
    /blur\(/,
  );
  const toolbar = page.locator(".mobileMapControlGroup");
  await expect(toolbar).toHaveAttribute("data-gk-live-toolbar", "");
  await expect(toolbar).toHaveCSS("backdrop-filter", /blur\(/);
  await expect(toolbar.locator("[data-lg-canvas], canvas")).toHaveCount(0);
  await expect(toolbar).toHaveAttribute("data-orientation", "vertical");
  for (const id of ["#mobileMapStyleBtn", "#mobileUserLocationBtn"]) {
    await expect(page.locator(id)).toHaveAttribute("data-gk-live-item", "");
    await assertContextGeometry(page.locator(id));
    expect(
      await page.locator(id).evaluate((e) => {
        const r = e.getBoundingClientRect();
        return e.contains(
          globalThis.globalThis.document.elementFromPoint(
            r.x + r.width / 2,
            r.y + r.height / 2,
          ),
        );
      }),
    ).toBe(true);
  }
  const styleGlyph = page.locator("#mobileMapStyleBtn svg[data-phosphor-icon]");
  await expect(styleGlyph).toHaveAttribute("data-phosphor-icon", "map-trifold");
  await page.locator("#mobileMapStyleBtn").click();
  await expect(styleGlyph).toHaveAttribute("data-phosphor-icon", "globe-hemisphere-west");
  await expect(styleGlyph).toHaveAttribute("data-phosphor-weight", "fill");
  await page.locator("#mobileMapStyleBtn").click();
  await expect(styleGlyph).toHaveAttribute("data-phosphor-icon", "map-trifold");
  const location = page.locator("#mobileUserLocationBtn");
  const locationGlyph = location.locator("svg[data-phosphor-icon=navigation-arrow]");
  await expect(location).toHaveAttribute("aria-pressed", "false");
  await expect(locationGlyph).toHaveAttribute("data-phosphor-weight", "regular");
  await expect(locationGlyph.locator('g[transform="rotate(90 128 128)"]')).toHaveCount(1);
  await location.click();
  await expect(location).toHaveAttribute("aria-pressed", "true");
  await expect(locationGlyph).toHaveAttribute("data-phosphor-weight", "fill");
  await expect(locationGlyph.locator('g[transform="rotate(90 128 128)"]')).toHaveCount(1);
  await location.click();
  await expect(location).toHaveAttribute("aria-pressed", "false");
  await expect(locationGlyph).toHaveAttribute("data-phosphor-weight", "regular");
  await expect(page.locator("#map")).toBeVisible();
  await page.locator("#mobileMapStyleBtn").focus();
  await page.keyboard.press("ArrowDown");
  await expect(location).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#mobileMapStyleBtn")).toBeFocused();
});

test("stock renderer remains available behind the opted-in Renfo header where worker GL2 is available", async ({
  page,
}) => {
  await stubMobileApp(page);
  await page.route("**/stock-capability-fixture", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Local capability fixture</title>",
    }),
  );
  await page.goto("/stock-capability-fixture");
  const supported = await page.evaluate(async () => {
    if (!globalThis.Worker || !globalThis.OffscreenCanvas) return false;
    const url = globalThis.URL.createObjectURL(
      new globalThis.Blob(
        [`self.postMessage(Boolean(new OffscreenCanvas(16,16).getContext("webgl2")));`],
        { type: "application/javascript" },
      ),
    );
    try {
      return await new Promise((resolve, reject) => {
        const worker = new globalThis.Worker(url, { type: "module" });
        const timer = globalThis.setTimeout(() => {
          worker.terminate();
          reject(new Error("Worker capability probe timed out"));
        }, 5000);
        worker.onmessage = (event) => {
          globalThis.clearTimeout(timer);
          worker.terminate();
          resolve(event.data === true);
        };
        worker.onerror = (error) => {
          globalThis.clearTimeout(timer);
          worker.terminate();
          reject(error);
        };
      });
    } finally {
      globalThis.URL.revokeObjectURL(url);
    }
  });
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  const button = page.locator("#accountOpenBtn");
  const surface = button.locator("xpath=ancestor::*[@data-lg-toolbar][1]");
  if (supported) {
    await expect(surface).toHaveAttribute("data-lg-entered", "");
    await expect(surface).not.toHaveAttribute("data-lg-fallback");
    await expect(surface.locator("[data-lg-canvas]").first()).toHaveCSS(
      "pointer-events",
      "none",
    );
  } else {
    await expect(surface).toHaveAttribute("data-lg-fallback", "");
    await expect(surface).not.toHaveAttribute("data-lg-entered");
  }
  // Verify the underlying native renderer remains selectable without
  // replacing the component or its event/selection lifecycle.
  await page.evaluate(() => {
    delete globalThis.document.documentElement.dataset.gkLiveNative;
  });
  const canvas = surface.locator(":scope > [data-lg-canvas]");
  if (supported) {
    await expect(canvas).toHaveCount(1);
    await expect(canvas).toHaveCSS("visibility", "visible");
  } else {
    await expect(surface).toHaveAttribute("data-lg-fallback", "");
    await expect(canvas).toHaveCount(0);
    const fallback = await surface.evaluate((node) => {
      const style = globalThis.getComputedStyle(node);
      const c = globalThis.document.createElement("canvas");
      c.width = c.height = 1;
      const ctx = c.getContext("2d");
      ctx.fillStyle = style.backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      return {
        alpha: ctx.getImageData(0, 0, 1, 1).data[3],
        shadow: style.boxShadow,
        filter: style.backdropFilter || style.webkitBackdropFilter,
      };
    });
    expect(fallback.alpha).toBeGreaterThan(0);
    expect(fallback.shadow).toContain("inset");
    expect(fallback.filter).toContain("blur(8px)");
  }
  // Stock remains independently rendered: no custom directional mask on
  // its decorative face after the opt-in is removed.
  expect(
    await surface.evaluate((node) => {
      const s = globalThis.getComputedStyle(node, "::before");
      return s.maskImage || s.webkitMaskImage;
    }),
  ).toBe("none");
  await page.evaluate(() => {
    globalThis.document.documentElement.dataset.gkLiveNative =
      globalThis.document.documentElement.dataset.effectiveTheme;
  });
  if (supported) await expect(canvas).toHaveCSS("visibility", "hidden");
  else {
    await expect(canvas).toHaveCount(0);
    await expect(surface).toHaveAttribute("data-lg-fallback", "");
  }
  await expect(surface).toHaveCSS("backdrop-filter", /blur\(10px\)/);
  console.log(
    "RENFO_STOCK_FRAME",
    JSON.stringify({
      workerGL2: supported,
      entered: (await surface.getAttribute("data-lg-entered")) !== null,
      fallback: (await surface.getAttribute("data-lg-fallback")) !== null,
    }),
  );
  await button.click();
  await expect(page.locator("#authDialog")).toBeVisible();
});

test("original upstream fallback remains interactive if browser workers are unavailable", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(globalThis, "Worker", { value: undefined, configurable: true }),
  );
  await stubMobileApp(page);
  await page.goto("/");
  const button = page.locator("#accountOpenBtn");
  const surface = button.locator("xpath=ancestor::*[@data-lg-toolbar][1]");
  await expect(surface).toHaveAttribute("data-lg-fallback", "");
  await expect(surface).not.toHaveAttribute("data-lg-entered");
  await button.click();
  await expect(page.locator("#authDialog")).toBeVisible();
  await page.locator("#authCloseBtn").click();
  await expect(page.locator("#authModal")).toBeHidden();
});

// Real text labels in stock menu/segment surfaces must retain ordinary 4.5:1
// even if an intentionally separately reviewed non-text icon target changes.
test("stock catalog menu ordinary text stays readable in both appearances", async ({
  page,
}, info) => {
  test.setTimeout(60000);
  await stubMobileApp(page);
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator("html")).toHaveAttribute("data-effective-theme", theme);
    await page.locator("[data-renfo-control=optionsBtn]").click();
    const popup = page.locator("[data-renfo-menu=optionsMenu]:not([inert])");
    await expect(popup).toBeVisible();
    await page.mouse.move(1, 1);
    for (const row of ["groupMenuRow", "sortMenuRow"]) {
      await assertRenderedStockText(
        page,
        `[data-renfo-menu=optionsMenu]:not([inert]) [data-renfo-control=${row}] [data-lg-menu-label]`,
        info,
        `stock-${theme}-${row}`,
      );
    }
    await page.keyboard.press("Escape");
    await expect(popup).toBeHidden();
  }
});

test("icon actions retain shared toolbar geometry while external detail actions remain links", async ({
  page,
}) => {
  await stubMobileApp(page);
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  for (const selector of [
    "#accountOpenBtn",
    "[data-renfo-control=optionsBtn]",
    "#mapCheckInBtn",
    "#mobileMapStyleBtn",
    "#mobileUserLocationBtn",
  ]) {
    const item = page.locator(selector);
    const live = selector.startsWith("#map") || selector.startsWith("#mobile");
    const itemAttribute = live ? "data-gk-live-item" : "data-lg-toolbar-item";
    const toolbarAttribute = live ? "data-gk-live-toolbar" : "data-lg-toolbar";
    await expect(item).toHaveAttribute(itemAttribute, "");
    await assertContextGeometry(item);
    const optical = item.locator(`xpath=ancestor::*[@${toolbarAttribute}][1]`);
    await expect(optical).toHaveAttribute(toolbarAttribute, "");
    await expect
      .poll(() =>
        item.evaluate((node) => {
          const r = node.getBoundingClientRect();
          return node.contains(
            globalThis.document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          );
        }),
      )
      .toBe(true);
  }
  const search = page.getByRole("searchbox", { name: "Search festivals" });
  await expect(search).toBeVisible();
  await expect(
    search.locator("xpath=ancestor::*[@data-lg-field='search'][1]"),
  ).toBeVisible();
  await search.fill("Mock Festival One");
  await expect(page.locator("#list .rowTitle")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toHaveValue("");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await search.blur();
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
  const close = page.locator("#authCloseBtn");
  await expect(close).toHaveAttribute("data-lg-toolbar-item", "");
  await assertContextGeometry(close);
  await close.click();
  await page.locator('[data-id="1"]').click();
  await expect(page.locator("#detailCloseBtn")).toHaveAttribute(
    "data-lg-toolbar-item",
    "",
  );
  // Detail More is a dedicated standalone action; the header role must not
  // silently change that independent 44px circle or the shared optical ellipsis.
  const detailMore = page.locator("[data-renfo-control=detailMoreBtn]");
  await expect(detailMore).toHaveCSS("height", "44px");
  await expect(
    detailMore.locator("xpath=ancestor::*[@data-renfo-menu-trigger-toolbar][1]"),
  ).toHaveCSS("height", "44px");
  await expect(detailMore.locator("[data-renfo-glyph=menuTrigger]")).toHaveCSS(
    "width",
    "28px",
  );
  const directions = page.locator("#detailActionDirections");
  await expect(directions).toHaveRole("link");
  await expect(directions.locator('svg g[transform="rotate(90 128 128)"]')).toHaveCount(
    0,
  );
  const a = await directions.boundingBox();
  expect(a.width).toBe(44);
  expect(a.height).toBe(44);
});

test("header More stays in the contextual toolbar across resize and keyboard activation", async ({
  page,
}) => {
  test.setTimeout(45000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 844 });
  await stubMobileApp(page);
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  const more = page.getByRole("button", { name: "Display grouping and sorting options" });
  const settings = page.getByRole("button", { name: "Open settings" });
  const collapse = page.getByRole("button", { name: "Collapse list panel" });
  const expand = page.getByRole("button", { name: "Expand list panel" });
  await expect(
    collapse.locator("svg[data-phosphor-icon=sidebar-simple]"),
  ).toHaveAttribute("data-phosphor-weight", "fill");
  await collapse.click();
  await expect(expand).toBeVisible();
  // Inactive/open utility uses the stable regular 23px role; the selected
  // sidebar state still uses the explicit filled glyph. Size and state remain
  // testable independently rather than inheriting the old 18px bold rule.
  const expandGlyph = expand.locator("svg[data-phosphor-icon=sidebar-simple]");
  await expect(expandGlyph).toHaveAttribute("data-phosphor-weight", "regular");
  await expect(expandGlyph).toHaveCSS("width", "23px");
  await expect(expandGlyph).toHaveCSS("height", "23px");
  await expand.click();
  await expect(collapse).toBeVisible();
  await expect(
    collapse.locator("svg[data-phosphor-icon=sidebar-simple]"),
  ).toHaveAttribute("data-phosphor-weight", "fill");
  const menu = page.getByRole("menu", { name: "Display grouping and sorting options" });
  const read = async (control) =>
    control.evaluate((node) => {
      const face = node.closest("[data-lg-toolbar]");
      return {
        item: [node.offsetWidth, node.offsetHeight],
        face: [face.offsetWidth, face.offsetHeight],
        surfaces: node.closest("#headerActions").querySelectorAll("[data-lg-toolbar]")
          .length,
        nested: Boolean(node.closest("[data-renfo-menu-trigger-toolbar]")),
        hidden: Boolean(node.querySelector("[data-lg-surface],[data-lg-canvas]")),
      };
    });
  for (const [width, item, outer, glyph] of [
    [1280, 36, 42, 28],
    [640, 44, 44, 28],
    [1280, 36, 42, 28],
  ]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(more).toHaveCSS("height", `${item}px`);
    const metrics = await read(more);
    expect(metrics).toEqual({
      item: [item, item],
      face: [outer, outer],
      surfaces: 3,
      nested: false,
      hidden: false,
    });
    expect(await read(settings)).toEqual(metrics);
    if (await collapse.isVisible()) expect(await read(collapse)).toEqual(metrics);
    await expect(more.locator("[data-renfo-glyph=menuTrigger]")).toHaveCSS(
      "width",
      `${glyph}px`,
    );
    const dots = more.locator("svg[data-phosphor-icon=dots-three]");
    await expect(dots).toHaveAttribute("data-phosphor-weight", "bold");
    await expect(dots).toHaveCSS("width", "28px");
    await expect(dots).toHaveCSS("height", "28px");
    const ink = await dots.evaluate((svg) => {
      const box = svg.getBoundingClientRect();
      const path = svg.getBBox();
      const target = svg.closest("button").getBoundingClientRect();
      return {
        width: (path.width * box.width) / 256,
        height: (path.height * box.height) / 256,
        x: box.x + box.width / 2 - target.x - target.width / 2,
        y: box.y + box.height / 2 - target.y - target.height / 2,
      };
    });
    expect(ink.width).toBeCloseTo(18.375, 2);
    expect(ink.height).toBeCloseTo(3.5, 2);
    expect(Math.abs(ink.x)).toBeLessThan(0.1);
    expect(Math.abs(ink.y)).toBeLessThan(0.1);
    await expect(more).toHaveAttribute("aria-haspopup", "menu");
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute("aria-expanded", "false");
  }
  await more.press("ArrowDown");
  const group = menu.getByRole("menuitem", { name: "Group by setting" });
  await expect(group).toBeFocused();
  await page.keyboard.press("ArrowRight");
  const choices = page.getByRole("menu", { name: "Group By" });
  await expect(choices).toBeVisible();
  await choices.getByRole("menuitemradio", { name: "State" }).click();
  await expect(menu).toBeHidden();
  await expect(more).toBeFocused();
  await expect(page.locator("#groupSelect")).toHaveValue("state");
});

for (const [width, hasTouch, expectedItem, expectedFace] of [
  [390, true, 44, 44],
  [640, false, 44, 44], // 200% desktop-equivalent viewport
  [951, true, 44, 44],
  [1280, false, 36, 42],
]) {
  test.describe(`contextual component geometry at ${width} with touch=${hasTouch}`, () => {
    test.use({ viewport: { width, height: 720 }, hasTouch });
    test("standalone circles, grouped tools and action menu retain stock proportions", async ({
      page,
    }) => {
      test.setTimeout(60000); // actual font load plus nested Menu and inline picker interactions
      const fontResponses = [];
      page.on("response", (response) => {
        if (response.request().resourceType() === "font") fontResponses.push(response);
      });
      await stubMobileApp(page, { standaloneApp: hasTouch });
      await page.goto("/");
      await expect(page.locator("#list .rowTitle")).toHaveCount(2);
      expect(
        await page.evaluate(() => globalThis.document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      const button = page.locator("[data-renfo-control=optionsBtn]");
      const face = button.locator("xpath=ancestor::*[@data-lg-toolbar][1]");
      const expectedGlyph = 28;
      await expect(button).toHaveCSS("height", `${expectedItem}px`);
      await expect(face).toHaveCSS("height", `${expectedFace}px`);
      await expect(face).not.toHaveAttribute("data-renfo-menu-trigger-toolbar");
      await expect(button.locator("[data-renfo-glyph=menuTrigger]")).toHaveCSS(
        "width",
        `${expectedGlyph}px`,
      );
      await expect(button.locator("[data-renfo-glyph=menuTrigger]")).toHaveCSS(
        "height",
        `${expectedGlyph}px`,
      );
      await expect(button.locator("[data-renfo-icon=ellipsis]")).toHaveCount(1);
      await expect(button.locator("svg[data-renfo-icon=ellipsis]")).toHaveAttribute(
        "data-phosphor-weight",
        "bold",
      );
      for (const [id, weight] of [
        ["#mobileMapStyleBtn", "fill"],
        ["#mobileUserLocationBtn", "regular"],
        ["#mapCheckInBtn", "regular"],
      ]) {
        const glyph = page.locator(id + " svg[data-phosphor-icon]");
        await expect(glyph).toHaveCSS("width", "23px");
        await expect(glyph).toHaveCSS("height", "23px");
        await expect(glyph).toHaveAttribute("data-phosphor-weight", weight);
      }

      const account = page.locator("#accountOpenBtn");
      await expect(account).toHaveCSS("height", `${expectedItem}px`);
      await expect(account.locator("xpath=ancestor::*[@data-lg-toolbar][1]")).toHaveCSS(
        "height",
        `${expectedFace}px`,
      );
      expect(
        await button.evaluate((node) => {
          const r = node.getBoundingClientRect();
          return node.contains(
            globalThis.document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          );
        }),
      ).toBe(true);
      const grouped = page.locator(".mobileMapControlGroup");
      const mobileLayout = await page
        .locator("body")
        .evaluate((body) => body.classList.contains("mobile-mode"));
      await expect(grouped).toHaveCSS("padding-top", mobileLayout ? "0px" : "3px");
      await expect(page.locator("#mobileMapStyleBtn")).toHaveCSS(
        "height",
        `${expectedItem}px`,
      );
      const search = page.getByRole("searchbox", { name: "Search festivals" });
      await expect(
        search.locator("xpath=ancestor::*[@data-lg-field='search'][1]"),
      ).toHaveCSS("height", "46px");
      await expect(search).toHaveCSS("font-size", "16px");
      await expect(search).toHaveCSS("font-weight", "460");
      await expect(search).toHaveCSS("letter-spacing", "normal");
      const font = await search.evaluate(async (input) => {
        const face = await globalThis.document.fonts.load(
          '460 16px "Inter Variable"',
          "Search",
        );
        return {
          family: globalThis.getComputedStyle(input).fontFamily,
          bodyFamily: globalThis.getComputedStyle(globalThis.document.body).fontFamily,
          loaded: face.some(
            (entry) =>
              entry.status === "loaded" && entry.family.includes("Inter Variable"),
          ),
          resources: globalThis.performance
            .getEntriesByType("resource")
            .filter((entry) => /\.woff2(?:\?|$)/.test(entry.name))
            .map((entry) => new URL(entry.name).origin),
          origin: globalThis.location.origin,
        };
      });
      expect(font.family).toContain("Inter Variable");
      expect(font.bodyFamily).not.toContain("Inter Variable");
      expect(font.loaded).toBe(true);
      // Vite and WebKit can omit font entries from Resource Timing. Observe
      // the actual font responses as well, and validate the delivered WOFF2
      // bytes rather than depending on a performance-name serialization.
      expect(font.resources.every((origin) => origin === font.origin)).toBe(true);
      await expect.poll(() => fontResponses.length).toBeGreaterThan(0);
      for (const response of fontResponses) {
        expect(new URL(response.url()).origin).toBe(font.origin);
        expect(response.ok()).toBe(true);
        expect((await response.body()).subarray(0, 4).toString("ascii")).toBe("wOF2");
      }
      if (hasTouch) await button.tap();
      else await button.click();
      const menu = page.locator("[data-renfo-menu=optionsMenu]:not([inert])");
      const row = menu.locator("[data-renfo-control=groupMenuRow]");
      await expect(row).toHaveCSS("min-height", "36px");
      await expect(row).toHaveCSS("font-size", "15px");
      await expect(row).toHaveCSS("line-height", "20px");
      expect(await row.evaluate((node) => node.offsetHeight)).toBe(36);
      await expect(row.locator("[data-renfo-glyph=menu]")).toHaveCSS("width", "16px");
      await expect(row.locator("[data-renfo-glyph=menu]")).toHaveCSS("height", "16px");
      await row.click();
      const subChoice = page.locator(
        "[data-renfo-menu=groupChoices]:not([inert]) [data-value=state]",
      );
      await expect(subChoice).toHaveCSS("min-height", "36px");
      await expect(subChoice).toHaveCSS("font-size", "15px");
      expect(await subChoice.evaluate((node) => node.offsetHeight)).toBe(36);
      await subChoice.click();
      await expect(menu).toBeHidden();

      // The inline settings picker uses native glass Menu radio rows and
      // keeps stock 36px density across both pointer types.
      await account.click();
      const themeTrigger = page.getByRole("button", { name: "App theme: System" });
      if (hasTouch) await themeTrigger.tap();
      else await themeTrigger.click();
      const themeMenu = page.getByRole("menu", { name: "App theme" });
      await expect(themeMenu.getByRole("menuitemradio", { checked: true })).toHaveText(
        "System",
      );
      const themeChoice = themeMenu.getByRole("menuitemradio", {
        name: "Light",
        exact: true,
      });
      await expect(themeChoice).toHaveCSS("min-height", "36px");
      await expect(themeChoice).toHaveCSS("font-size", "15px");
      await expect(themeChoice).toHaveCSS("line-height", "20px");
      expect(await themeChoice.evaluate((node) => node.offsetHeight)).toBe(36);
      if (hasTouch) await themeChoice.tap();
      else await themeChoice.click();
      await expect(themeMenu).toBeHidden();
      await expect(page.getByRole("button", { name: "App theme: Light" })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-effective-theme", "light");
    });
  });
}
