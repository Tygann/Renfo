import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

const conditions = [
  ["Clear", "#ffd66b"],
  ["PartlyCloudy", "#ffd66b"],
  ["Cloudy", "#f8fbff"],
  ["Rain", "#6ab9ff"],
  ["Thunderstorms", "#ffd65a"],
  ["Fog", "#ccd9eb"],
  ["Windy", "#d3dff2"],
  ["Snow", "#a8deff"],
];
for (const theme of ["light", "dark"]) {
  test(
    "forecast uses original full-color decorative artwork at 20px in " + theme,
    async ({ page }, info) => {
      await page.setViewportSize({ width: 412, height: 915 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await stubMobileApp(page, { standaloneApp: true });
      await page.route("**/api/weather**", (route) =>
        route.fulfill({
          json: {
            forecastDaily: {
              metadata: { units: "f" },
              days: conditions.map(([conditionCode], index) => ({
                forecastStart: "2026-03-" + String(16 + index),
                temperatureMax: 66 - index,
                temperatureMin: 49 - index,
                conditionCode,
                ...(index === 3 ? { precipitationChance: 0.7 } : {}),
              })),
            },
          },
        }),
      );
      await page.goto("/f/wi-mock-festival-one");
      await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One");
      const rows = page.locator("#detailWeatherRows .detailWeatherRow");
      await expect(rows).toHaveCount(conditions.length);
      const expand = page.getByRole("button", { name: "Expand forecast" });
      await expand.focus();
      await page.keyboard.press("Enter");
      await expect(expand).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Collapse forecast" }),
      ).toHaveAttribute("aria-expanded", "true");
      for (const [index, [, color]] of conditions.entries()) {
        const icon = rows.nth(index).locator(".detailWeatherIcon svg");
        await expect(icon).toBeVisible();
        await expect(icon).toHaveAttribute("aria-hidden", "true");
        await expect(icon).toHaveAttribute("viewBox", "0 0 24 24");
        await expect(icon).toHaveCSS("width", "20px");
        await expect(icon).toHaveCSS("height", "20px");
        expect(await icon.evaluate((node) => node.innerHTML)).toContain(color);
        expect(await icon.evaluate((node) => node.outerHTML)).not.toMatch(
          /data-phosphor|data-lucide|href=/i,
        );
      }
      await expect(rows.nth(3).locator(".detailWeatherPrecip")).toHaveText("70%");
      await page.locator("#detailWeatherRows").screenshot({
        path: info.outputPath("forecast-" + theme + ".png"),
        animations: "disabled",
      });
      await page.getByRole("button", { name: "Collapse forecast" }).click();
      await expect(rows.nth(1)).toBeHidden();
    },
  );
}
