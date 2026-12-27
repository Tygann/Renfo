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
async function chooseTheme(page, preference) {
  await page.getByRole("combobox", { name: "App theme" }).click();
  await expect(page.getByRole("listbox", { name: "App theme" })).toBeVisible();
  await page
    .getByRole("option", {
      name: preference[0].toUpperCase() + preference.slice(1),
      exact: true,
    })
    .click();
  await expect(page.getByRole("listbox", { name: "App theme" })).toBeHidden();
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

test("site Light on a dark device reopens a Light theme menu, with keyboard and resume", async ({
  page,
}) => {
  test.setTimeout(45000);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1024, height: 720 });
  await stubMobileApp(page, { standaloneApp: true });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  const control = page.getByRole("combobox", { name: "App theme" });
  const menu = page.getByRole("listbox", { name: "App theme" });
  await control.click();
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCSS("color-scheme", "dark");
  await page.getByRole("option", { name: "Light", exact: true }).click();
  await expectTheme(page, "light", "light");
  await control.click();
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCSS("color-scheme", "light");
  // A queued scroll from revealing the settings row must reposition rather than dismiss the popup.
  await page
    .locator("#settingsRootView .settingsPageBody")
    .evaluate((node) => node.dispatchEvent(new Event("scroll")));
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCSS("color", "rgba(0, 0, 0, 0.92)");
  await expect(page.getByRole("option", { name: "Light", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const rgb = await menu.evaluate((node) => {
    const c = globalThis.document.createElement("canvas");
    c.width = c.height = 1;
    const ctx = c.getContext("2d");
    ctx.fillStyle = globalThis.getComputedStyle(node).backgroundColor;
    ctx.fillRect(0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data);
  });
  expect(rgb[0]).toBeGreaterThan(210);
  expect(Math.max(...rgb.slice(0, 3)) - Math.min(...rgb.slice(0, 3))).toBeLessThanOrEqual(
    2,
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
  await expect(page.getByRole("option", { name: "Light", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.locator("#authCloseBtn").click();
  await expect(menu).toBeHidden();
  await expect(page.locator("#authModal")).toBeHidden();
});

test("neutral frosted panel material stays consistent through theme and page lifecycle", async ({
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
    const result = await page
      .locator("#headerActions .toolbarButton:visible")
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const style = globalThis.getComputedStyle(node);
          return {
            background: style.backgroundColor,
            filter: style.backdropFilter || style.webkitBackdropFilter,
            faceOpacity: Number(globalThis.getComputedStyle(node, "::before").opacity),
            reflection: globalThis.getComputedStyle(node, "::before").backgroundImage,
            hostBorderImage: style.borderImageSource,
            oldBackground: style.backgroundImage,
            materialTheme: style.getPropertyValue("--panel-material-theme").trim(),
            shadow: style.boxShadow,
            color: style.color,
          };
        }),
      );
    expect(result.length).toBeGreaterThan(0);
    expect(new Set(result.map((item) => item.background)).size).toBe(1);
    const first = result[0];
    expect(first.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(first.faceOpacity).toBeCloseTo(0.74, 2);
    expect(first.hostBorderImage).toBe("none");
    expect(first.shadow).toBe("none");
    expect(first.reflection).toMatch(
      /circle-44-(?:dark-raised|dark|light)\.webp|data:image\/webp/,
    );
    expect(first.oldBackground).toBe("none");
    expect(first.filter).toContain("blur(8px)");
    expect(first.materialTheme).toMatch(
      theme === "dark" ? /^dark(?:-raised)?$/ : /^light$/,
    );
    expect(new Set(result.map((item) => item.reflection)).size).toBe(1);
    expect(first.color).toBe(
      theme === "dark" ? "rgba(255, 255, 255, 0.92)" : "rgba(0, 0, 0, 0.92)",
    );
    // The original shader asset is neutral and never samples map pixels;
    // browser-native backdrop composition reveals the underlying surface.
    const pixel = await page.locator("#accountOpenBtn").evaluate(async (node) => {
      const canvas = globalThis.document.createElement("canvas");
      const source = globalThis.getComputedStyle(node, "::before").backgroundImage;
      const image = new globalThis.Image();
      image.src = source.slice(4, -1).replace(/^["']|["']$/g, "");
      await image.decode();
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);
      const x = Math.floor(canvas.width / 2);
      const y = Math.floor(canvas.height / 2);
      return Array.from(ctx.getImageData(x, y, 1, 1).data);
    });
    expect(
      Math.max(...pixel.slice(0, 3)) - Math.min(...pixel.slice(0, 3)),
    ).toBeLessThanOrEqual(2);
    expect(pixel[0]).toBeGreaterThan(theme === "dark" ? 20 : 200);
    if (theme === "dark") expect(pixel[0]).toBeLessThan(90);
    expect(pixel[3]).toBeGreaterThanOrEqual(220);
    await expect(page.locator("#headerActions canvas")).toHaveCount(0);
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
  const bounds = await button.boundingBox();
  await expect(button).toHaveCSS("filter", "none");
  await button.hover();
  if (await page.evaluate(() => globalThis.matchMedia("(hover: hover)").matches)) {
    await expect(button).toHaveCSS("filter", "brightness(1.14)");
    await expect(button).toHaveCSS("box-shadow", "none");
  }
  await page.mouse.down();
  await expect(button).toHaveCSS("filter", "brightness(1.14)");
  await page.mouse.up();
  await expect(page.locator("#authDialog")).toBeVisible();
  await page.locator("#authCloseBtn").click();
  await page.mouse.move(0, 0);
  await expect(button).toHaveCSS("filter", "none");
  const after = await button.boundingBox();
  expect(after.width).toBe(bounds.width);
  expect(after.height).toBe(bounds.height);
  await button.focus();
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#authDialog")).toBeVisible();
});

test("stationary panel controls never initialize a shader or block navigation", async ({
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
  await page.locator("#optionsBtn").click();
  await expect(page.locator("#optionsMenu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#optionsMenu")).toBeHidden();
  expect(await page.evaluate(() => globalThis.__fixtureGlassRequests)).toBe(0);
  await expect(page.locator("#headerActions canvas")).toHaveCount(0);
  await expectTheme(page, "light", "light");
});

test("forced colors use an opaque accessible panel material without losing focus", async ({
  page,
}) => {
  await stubMobileApp(page);
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  const supported = await page.evaluate(
    () => globalThis.matchMedia("(forced-colors: active)").matches,
  );
  if (supported) {
    await expect(page.locator("#accountOpenBtn")).toHaveCSS("backdrop-filter", "none");
    await expect(page.locator("#optionsBtn")).toHaveCSS("backdrop-filter", "none");
    await expect(page.locator("#optionsBtn")).toHaveCSS("border-image-source", "none");
    expect(
      await page
        .locator("#optionsBtn")
        .evaluate((n) => globalThis.getComputedStyle(n, "::before").content),
    ).toBe("none");
  }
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
    await expect(page.locator("#optionsBtn")).toBeDisabled();
    await expect(page.locator("#headerActions canvas")).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.locator("#accountOpenBtn")).toBeEnabled();
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
});

test("Theme uses a plain inline disclosure without changing the themed picker", async ({
  page,
}, info) => {
  test.setTimeout(45000);
  await stubMobileApp(page, { standaloneApp: true });
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  const control = page.getByRole("combobox", { name: "App theme" });
  const row = page.locator("#settingsThemeRow");
  const menu = page.getByRole("listbox", { name: "App theme" });
  for (const width of [390, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    await page.locator("#accountOpenBtn").click();
    await expect(row).toBeVisible();
    for (const scheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: scheme });
      await expect(control).toHaveText("System");
      await expect(control).not.toHaveAttribute("data-panel-material");
      await expect(control.locator('svg[aria-hidden="true"] path')).toHaveAttribute(
        "d",
        "M8 10l4-4 4 4M8 14l4 4 4-4",
      );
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
          triggerHeight: box.height,
          rightInset: rowBox.right - box.right,
          rowPadding: Number.parseFloat(
            globalThis.getComputedStyle(rowNode).paddingRight,
          ),
        };
      });
      expect(appearance.background).toBe("rgba(0, 0, 0, 0)");
      expect(appearance.shadow).toBe("none");
      expect(appearance.borderImage).toBe("none");
      expect(appearance.before).toBe("none");
      expect(appearance.after).toBe("none");
      expect(appearance.rowHeight).toBeGreaterThanOrEqual(44);
      expect(appearance.triggerHeight).toBeGreaterThanOrEqual(36);
      expect(appearance.rightInset).toBeCloseTo(appearance.rowPadding, 0);
      await control.evaluate((node) => node.blur());
      await row.screenshot({
        path: info.outputPath("inline-theme-" + width + "-" + scheme + ".png"),
        animations: "disabled",
      });
      await row.getByText("Theme", { exact: true }).click();
      await expect(menu).toBeVisible();
      await expect(menu).toHaveCSS("color-scheme", scheme);
      await expect(control).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(control).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(menu).toBeVisible();
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await expect(control).toHaveText("Dark");
      await expectTheme(page, "dark", "dark");
      const rowAfter = await row.boundingBox();
      expect(rowAfter.height).toBeCloseTo(appearance.rowHeight, 1);
      await chooseTheme(page, "system");
      await expectTheme(page, "system", scheme);
    }
    await page.locator("#authCloseBtn").click();
    await expect(page.locator("#authModal")).toBeHidden();
  }
});

test("glass settings controls have one clean optical edge without a dark border-image seam", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1024, height: 720 },
    deviceScaleFactor: 2,
    colorScheme: "dark",
  });
  try {
    const page = await context.newPage();
    await stubMobileApp(page, { standaloneApp: true });
    await page.goto("/");
    await expect(page.locator("#list .rowTitle")).toHaveCount(2);
    await page.locator("#accountOpenBtn").click();
    await expect(page.locator("#authDialog")).toBeVisible();
    await page.mouse.move(0, 0);
    for (const selector of ["#authCloseBtn"]) {
      const control = page.locator(selector);
      const box = await control.boundingBox();
      const clip = {
        x: box.x - 5,
        y: box.y - 5,
        width: box.width + 10,
        height: box.height + 10,
      };
      const screenshot = await page.screenshot({ clip, animations: "disabled" });
      const minRelative = await page.evaluate(
        async ({ data, clip, box }) => {
          const img = new globalThis.Image();
          img.src = "data:image/png;base64," + data;
          await img.decode();
          const c = globalThis.document.createElement("canvas");
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          const g = c.getContext("2d");
          g.drawImage(img, 0, 0);
          const scale = c.height / clip.height;
          const r = box.height / 2;
          const pixel = (angle, offset) => {
            const a = (angle * Math.PI) / 180;
            const x = Math.round((5 + r - (r + offset) * Math.cos(a)) * scale);
            const y = Math.round((5 + r + (r + offset) * Math.sin(a)) * scale);
            const [red, green, blue] = g.getImageData(x, y, 1, 1).data;
            return (red + green + blue) / 3;
          };
          const differences = [];
          // Avoid the icon, text and the intentional bright top/bottom highlight.
          for (const angle of [-50, -35, -20, 20, 35, 50]) {
            const background = pixel(angle, 2.5);
            for (const offset of [-0.5, 0, 0.5, 1])
              differences.push(pixel(angle, offset) - background);
          }
          return Math.min(...differences);
        },
        { data: screenshot.toString("base64"), clip, box },
      );
      expect(
        minRelative,
        selector + " outer edge should not be darker than the nearby panel",
      ).toBeGreaterThanOrEqual(-8);
      const material = await control.evaluate((n) => {
        const host = globalThis.getComputedStyle(n);
        const face = globalThis.getComputedStyle(n, "::before");
        return {
          host: host.borderImageSource,
          shadow: host.boxShadow,
          surface: host.backgroundColor,
          filter: host.backdropFilter || host.webkitBackdropFilter,
          opacity: Number(face.opacity),
          pointer: face.pointerEvents,
          clip: face.clipPath,
          source:
            face.borderImageSource === "none"
              ? face.backgroundImage
              : face.borderImageSource,
        };
      });
      expect(material.host).toBe("none");
      expect(material.shadow).toBe("none");
      expect(material.surface).not.toBe("rgba(0, 0, 0, 0)");
      expect(material.filter).toContain("blur(8px)");
      expect(material.opacity).toBeCloseTo(0.74, 2);
      expect(material.pointer).toBe("none");
      expect(material.clip).toContain("round");
      expect(material.source).toMatch(/circle-44-dark.*\.webp|data:image\/webp/);
    }
    await page.getByRole("combobox", { name: "App theme" }).click();
    await expect(page.getByRole("listbox", { name: "App theme" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox", { name: "App theme" })).toBeHidden();
    await page.locator("#authCloseBtn").click();
    await expect(page.locator("#authModal")).toBeHidden();
  } finally {
    await context.close();
  }
});
