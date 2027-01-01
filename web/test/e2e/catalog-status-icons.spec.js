import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
import { festivalsPayload } from "./fixtures/app-fixture-data.mjs";

for (const theme of ["light", "dark"]) {
  test(
    "catalog status badges retain centered bold marks at 28px in " + theme,
    async ({ page }, info) => {
      await page.setViewportSize({ width: 412, height: 915 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.addInitScript(() =>
        globalThis.localStorage.setItem("renfo.showStatusIndicators", "true"),
      );
      await stubMobileApp(page, { standaloneApp: true });
      await page.route("**/api/festivals", (route) =>
        route.fulfill({
          json: [
            {
              ...festivalsPayload[0],
              name: "Fixture Inactive",
              dateBegin: "2000-01-01",
              dateEnd: "2000-01-02",
            },
            { ...festivalsPayload[1], name: "Fixture Discontinued", discontinued: true },
            {
              ...festivalsPayload[0],
              id: 3,
              slug: "fixture-active",
              name: "Fixture Active",
              dateBegin: "2000-01-01",
              dateEnd: "2099-01-01",
            },
          ],
        }),
      );
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-effective-theme", theme);
      for (const [id, status, provider, size] of [
        [1, "Inactive", "minus", 18],
        [2, "Discontinued", "x", 18],
        [3, "Active", "check", 13],
      ]) {
        const row = page.locator('[data-id="' + id + '"]');
        await expect(row).toBeVisible();
        const badge = row.locator(".rowStatusIndicator");
        await expect(badge).toHaveAttribute("aria-label", "Status: " + status);
        const svg = badge.locator("svg");
        await expect(svg).toHaveAttribute("data-phosphor-icon", provider);
        await expect(svg).toHaveAttribute("data-phosphor-weight", "bold");
        const metric = await badge.evaluate((node) => {
          const svg = node.querySelector("svg"),
            b = node.getBoundingClientRect(),
            r = svg.getBoundingClientRect(),
            p = svg.querySelector("path").getBBox();
          return {
            width: b.width,
            height: b.height,
            svgWidth: r.width,
            svgHeight: r.height,
            left: r.left - b.left,
            top: r.top - b.top,
            centerX:
              r.left - b.left + ((p.x + p.width / 2) * r.width) / 256 - b.width / 2,
            centerY:
              r.top - b.top + ((p.y + p.height / 2) * r.height) / 256 - b.height / 2,
            paintWidth: (p.width * r.width) / 256,
            paintHeight: (p.height * r.height) / 256,
            color: globalThis.getComputedStyle(node).color,
            background: globalThis.getComputedStyle(node).backgroundColor,
          };
        });
        console.log("CATALOG_BADGE", JSON.stringify({ theme, status, ...metric }));
        expect(metric.width).toBe(28);
        expect(metric.height).toBe(28);
        expect(metric.svgWidth).toBe(size);
        expect(metric.svgHeight).toBe(size);
        expect(metric.left).toBe((28 - size) / 2);
        expect(metric.top).toBe((28 - size) / 2);
        if (status !== "Active") {
          expect(Math.abs(metric.centerX)).toBeLessThan(0.05);
          expect(Math.abs(metric.centerY)).toBeLessThan(0.05);
        }
        await row.screenshot({
          path: info.outputPath(status.toLowerCase() + "-" + theme + ".png"),
          animations: "disabled",
        });
      }
    },
  );
}

for (const [width, hasTouch] of [
  [390, true],
  [1280, false],
]) {
  test.describe(`festival visibility settings at ${width}`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch });
    test("discontinued preference is Settings-only, updates list and map, and persists", async ({
      page,
    }) => {
      await stubMobileApp(page, { standaloneApp: hasTouch });
      await page.route("**/api/festivals", (route) =>
        route.fulfill({
          json: [
            festivalsPayload[0],
            { ...festivalsPayload[1], name: "Fixture Discontinued", discontinued: true },
          ],
        }),
      );
      await page.goto("/");
      const list = page.locator("#list"),
        visibleFestival = list.locator('[data-id="1"]'),
        discontinuedFestival = list.locator('[data-id="2"]');
      const expectPins = async (expected) => {
        await expect
          .poll(() =>
            page.evaluate(() =>
              (globalThis.__mockMapInstances?.at(-1)?.annotations || [])
                .filter((item) => item.data?.id)
                .map((item) => item.data.id)
                .sort(),
            ),
          )
          .toEqual(expected);
      };
      await expect(visibleFestival).toBeVisible();
      await expect(discontinuedFestival).toBeVisible();
      await expectPins([1, 2]);
      await page
        .getByRole("button", { name: "Display grouping and sorting options" })
        .click();
      const menu = page.locator("[data-renfo-menu=optionsMenu]:not([inert])");
      await expect(menu).toBeVisible();
      await expect(menu.getByText(/discontinued/i)).toHaveCount(0);
      await expect(
        menu.getByRole("menuitem", { name: "Toggle status badges" }),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      const openSettings = async () => {
        await page.locator("#accountOpenBtn").click();
        const toggle = page
          .locator("#settingsRootView")
          .getByRole("switch", { name: "Hide Discontinued Festivals" });
        await expect(toggle).toBeVisible();
        return toggle;
      };
      let toggle = await openSettings();
      await expect(toggle).not.toBeChecked();
      await toggle.click();
      await expect(toggle).toBeChecked();
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("renfo.hideDiscontinuedFestivals")),
        )
        .toBe("true");
      await page
        .locator("#settingsRootView")
        .getByRole("button", { name: "Close settings" })
        .click();
      await expect(discontinuedFestival).toHaveCount(0);
      await expect(visibleFestival).toBeVisible();
      await expectPins([1]);
      // A search matching only hidden data must neither claim no festivals
      // exist nor expose another shortcut that bypasses Settings.
      await page
        .getByRole("searchbox", { name: "Search festivals" })
        .fill("Fixture Discontinued");
      await expect(
        list.getByText(
          "Matching discontinued festivals are hidden. Change this in Settings.",
        ),
      ).toBeVisible();
      await expect(list.getByRole("switch")).toHaveCount(0);
      await expect(list.getByRole("button", { name: /show discontinued/i })).toHaveCount(
        0,
      );
      await page.reload();
      await expect(visibleFestival).toBeVisible();
      await expect(discontinuedFestival).toHaveCount(0);
      await expectPins([1]);
      toggle = await openSettings();
      await expect(toggle).toBeChecked();
      await toggle.click();
      await expect(toggle).not.toBeChecked();
      await page
        .locator("#settingsRootView")
        .getByRole("button", { name: "Close settings" })
        .click();
      await expect(discontinuedFestival).toBeVisible();
      await expectPins([1, 2]);
      await page.reload();
      await expect(discontinuedFestival).toBeVisible();
      await expectPins([1, 2]);
    });
  });
}
