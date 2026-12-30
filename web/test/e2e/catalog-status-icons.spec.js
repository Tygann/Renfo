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
