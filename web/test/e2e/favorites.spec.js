import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
async function revealMobileList(page, width) {
  if (width >= 500) return;
  const shell = page.locator("#mobileSheetShell");
  const offset = await shell.evaluate((el) =>
    Number.parseFloat(el.style.getPropertyValue("--mobile-sheet-offset")),
  );
  if (offset > 12) {
    const header = await page.locator("#listHeader").boundingBox();
    const x = header.x + header.width / 2,
      y = header.y + Math.min(40, header.height / 2);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 12 - offset, { steps: 12 });
    await page.mouse.up();
    await expect(shell).toHaveAttribute("data-snap", "full");
    await expect(shell).not.toHaveClass(/is-animating/);
  }
}

for (const width of [390, 1280])
  test(`favorite catalog, detail and map stay consistent at ${width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({
      colorScheme: width === 390 ? "dark" : "light",
      reducedMotion: "reduce",
    });
    await page.addInitScript(() =>
      globalThis.localStorage.setItem("renfo.showStatusIndicators", "true"),
    );
    await stubMobileApp(page, { standaloneApp: width < 500 });
    await page.goto("/");
    const row = page.locator('#list [data-id="1"]');
    await expect(row).toBeVisible();
    await revealMobileList(page, width);
    await expect(row).toBeInViewport();
    await expect(row.locator(".rowStatusIndicator")).toHaveCount(1);
    // Group first: no favorites should retain all other festivals.
    const group = page.locator("#groupSelect");
    await page
      .getByRole("button", { name: "Display grouping and sorting options" })
      .click();
    await page.getByRole("menuitem", { name: "Group by setting" }).click();
    await page.getByRole("menuitemradio", { name: "Favorite", exact: true }).click();
    await expect(group).toHaveValue("favorite");
    await expect(page.getByText("No favorites yet.", { exact: false })).toBeVisible();
    await expect(
      page.locator("#list .sectionHeader").filter({ hasText: "Others" }),
    ).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            !!globalThis.__mockMapInstances
              .at(-1)
              ?.annotations.find((a) => a.data?.id === 1),
        ),
      )
      .toBe(true);
    await page.evaluate(() => {
      globalThis.__favoriteMarkerProbe = globalThis.__mockMapInstances
        .at(-1)
        .annotations.find((a) => a.data?.id === 1);
    });
    await row.click();
    await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One");
    const more = page.getByRole("button", { name: "Open festival actions" });
    await more.click();
    await page.getByRole("menuitem", { name: "Favorite festival", exact: true }).click();
    await expect(
      page.locator("#detailTitle").getByRole("img", { name: "Favorite" }),
    ).toBeVisible();

    await expect
      .poll(() =>
        page.evaluate(
          () =>
            globalThis.__mockMapInstances.at(-1).annotations.find((a) => a.data?.id === 1)
              ?.glyphImage?.[1],
        ),
      )
      .toContain("favorite-heart.png");
    expect(
      await page.evaluate(
        () =>
          globalThis.__mockMapInstances
            .at(-1)
            .annotations.find((a) => a.data?.id === 1) ===
          globalThis.__favoriteMarkerProbe,
      ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath(`favorite-detail-${width}.png`),
      animations: "disabled",
    });
    await page.getByRole("button", { name: "Close festival details" }).click();
    await revealMobileList(page, width);
    await expect(row).toBeInViewport();
    await expect(row).toBeVisible();
    await expect(row.getByRole("img", { name: "Favorite" })).toBeVisible();
    await expect(row.locator(".rowStatusIndicator")).toHaveCount(1);
    await expect(
      page.locator("#list .sectionHeader").filter({ hasText: "Favorites" }),
    ).toBeVisible();
    await page.screenshot({
      path: info.outputPath(`favorite-list-${width}.png`),
      animations: "disabled",
    });
    await page.reload();
    await expect(row).toBeVisible();
    await revealMobileList(page, width);
    await expect(row).toBeInViewport();
    await expect(
      page.locator('#list [data-id="1"]').getByRole("img", { name: "Favorite" }),
    ).toHaveCount(1);
    await expect(group).toHaveValue("favorite");
    // Deep link survives reload; open the row if restored in list.
    if (!(await page.locator("#detailPanel").isVisible()))
      await page.locator('#list [data-id="1"]').click();
    await more.click();
    await page
      .getByRole("menuitem", { name: "Unfavorite festival", exact: true })
      .click();
    await expect(
      page.locator("#detailTitle").getByRole("img", { name: "Favorite" }),
    ).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            globalThis.__mockMapInstances.at(-1).annotations.find((a) => a.data?.id === 1)
              ?.glyphImage?.[1],
        ),
      )
      .toContain("crown.png");
    await page.getByRole("button", { name: "Close festival details" }).click();
    await expect(row).toBeVisible();
    await expect(row.getByRole("img", { name: "Favorite" })).toHaveCount(0);
    await expect(row.locator(".rowStatusIndicator")).toHaveCount(1);
    expect(
      await page.evaluate(() =>
        JSON.parse(globalThis.localStorage.getItem("renfo.favoriteFestivals")),
      ),
    ).toEqual([]);
  });
