import { expect, test } from "@playwright/test";
let glassControlTheme;
test.beforeAll(async () => {
  ({ glassControlTheme } = await import("@tygann/glasskit/theme"));
});
import { stubMobileApp } from "./fixtures/app-fixture.js";
import { assertRenderedStockText } from "./fixtures/stock-visible-text.js";

async function assertStock(page, selector, attribute) {
  const control = page.locator(selector);
  await expect(control).toBeVisible();
  await expect(control).toHaveAttribute(attribute, "");
  const observed = await control.evaluate((node) => ({
    oldFace: globalThis.getComputedStyle(node, "::before").backgroundImage,
    oldBorder: globalThis.getComputedStyle(node, "::before").borderImageSource,
    fit: node.getBoundingClientRect().width > 0,
  }));
  expect(observed.oldFace).toBe("none");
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
  if ((await control.getAttribute("data-lg-entered")) !== null) {
    await expect(control.locator("[data-lg-canvas]").first()).toHaveCSS(
      "pointer-events",
      "none",
    );
  } else await expect(control).toHaveAttribute("data-lg-fallback", "");
}

test("actual header controls use stock glass and retain menu, settings, and theme behavior", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await stubMobileApp(page);
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
  await page.getByRole("combobox", { name: "App theme" }).click();
  await page.getByRole("option", { name: "Light", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-effective-theme", "light");
  await assertStock(page, "#authCloseBtn", "data-lg-button");
  await page.locator("#authCloseBtn").click();
  await assertStock(page, "#accountOpenBtn", "data-lg-button");
  await assertStock(page, "[data-renfo-control=optionsBtn]", "data-lg-button");
  for (const selector of ["#accountOpenBtn", "[data-renfo-control=optionsBtn]"]) {
    const control = page.locator(selector);
    await expect(control).toHaveCSS(
      "min-height",
      glassControlTheme["--lg-button-height"],
    );
    const rect = await control.boundingBox();
    expect(rect.width).toBeGreaterThanOrEqual(44);
    expect(rect.height).toBeGreaterThanOrEqual(44);
  }
  await page.locator("[data-renfo-control=optionsBtn]").click();
  await expect(page.locator("[data-renfo-menu=optionsMenu]:not([inert])")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-renfo-menu=optionsMenu]:not([inert])")).toBeHidden();
  await page.locator("#accountOpenBtn").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#authDialog")).toBeVisible();
});

test("actual map uses stock vertical toolbar and standalone button, no map registration", async ({
  page,
}) => {
  await stubMobileApp(page);
  await page.goto("/");
  await expect(page.locator("#list .rowTitle")).toHaveCount(2);
  await assertStock(page, "#mapCheckInBtn", "data-lg-button");
  const toolbar = page.locator(".mobileMapControlGroup");
  await expect(toolbar).toHaveAttribute("data-lg-toolbar", "");
  await expect(toolbar).toHaveAttribute("data-orientation", "vertical");
  for (const id of ["#mobileMapStyleBtn", "#mobileUserLocationBtn"]) {
    await expect(page.locator(id)).toHaveAttribute("data-lg-toolbar-item", "");
    expect(
      await page.locator(id).evaluate((e) => {
        const r = e.getBoundingClientRect();
        return e.contains(
          globalThis.document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        );
      }),
    ).toBe(true);
  }
  await page.locator("#mobileMapStyleBtn").click();
  await page.locator("#mobileMapStyleBtn").click();
  await expect(page.locator("#map")).toBeVisible();
});

test("stock renderer genuinely draws an actual Renfo header where worker GL2 is available", async ({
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
  if (supported) {
    await expect(button).toHaveAttribute("data-lg-entered", "");
    await expect(button).not.toHaveAttribute("data-lg-fallback");
    await expect(button.locator("[data-lg-canvas]").first()).toHaveCSS(
      "pointer-events",
      "none",
    );
  } else {
    await expect(button).toHaveAttribute("data-lg-fallback", "");
    await expect(button).not.toHaveAttribute("data-lg-entered");
  }
  console.log(
    "RENFO_STOCK_FRAME",
    JSON.stringify({
      workerGL2: supported,
      entered: (await button.getAttribute("data-lg-entered")) !== null,
      fallback: (await button.getAttribute("data-lg-fallback")) !== null,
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
  await expect(button).toHaveAttribute("data-lg-fallback", "");
  await expect(button).not.toHaveAttribute("data-lg-entered");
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
