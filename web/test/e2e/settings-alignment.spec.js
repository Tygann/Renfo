import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

for (const width of [390, 1280]) {
  test(`settings content remains centered under its toolbar at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await stubMobileApp(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
    async function checkCenter(view) {
      const pageBounds = await page.locator(view).boundingBox();
      const bodyBounds = await page.locator(`${view} .settingsPageBody`).boundingBox();
      expect(bodyBounds.x + bodyBounds.width).toBeCloseTo(
        pageBounds.x + pageBounds.width,
        0,
      );
      const centers = await page.locator(view).evaluate((element) => {
        const header = element
          .querySelector(".settingsPageHeader")
          .getBoundingClientRect();
        const body = element.querySelector(".settingsPageBody");
        const child = [...body.children].find(
          (item) => !item.hidden && item.getClientRects().length,
        );
        const content = child.getBoundingClientRect();
        return {
          header: header.x + header.width / 2,
          content: content.x + content.width / 2,
        };
      });
      expect(Math.abs(centers.header - centers.content)).toBeLessThan(2);
    }
    await checkCenter("#settingsRootView");
    await page.getByRole("button", { name: "Open about", exact: true }).click();
    await checkCenter("#settingsAboutView");
    await page.locator("#settingsAboutBackBtn").click();
    await page.getByRole("button", { name: "Open account", exact: true }).click();
    await checkCenter("#settingsAccountView");
  });
}
