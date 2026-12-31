import { expect, test } from "@playwright/test";
import { enterGuild } from "./fixtures/guild-activity.js";

for (const width of [390, 1280]) {
  test(`primary Guild hub enters directly and switching is not a membership write (${width})`, async ({
    page,
  }, info) => {
    let writes = 0;
    await page.route("**/api/guild-feed", (r) => r.fulfill({ json: { items: [] } }));
    await page.route("**/api/guild-events", (r) => r.fulfill({ json: { items: [] } }));
    await enterGuild(page, { width, primary: true, onMutation: () => writes++ });
    const content = page.locator("#friendsModal");
    await expect(content.locator(".guildHubHero h3")).toHaveText("Fixture Guild");
    await expect(
      content.getByRole("button", { name: "Fixture Guild", exact: true }),
    ).toHaveCount(0);
    await expect(content.getByRole("tab", { name: "Feed" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(content.getByText("No guild activity yet.")).toBeVisible();
    await expect(content.locator(".guildHubTabs")).toHaveCSS("position", "sticky");
    await expect(content.locator(".guildHubTabs")).toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)",
    );
    await expect(content.locator(".guildHubHero h3")).toBeVisible();
    await expect(content.locator(".guildHubTag")).toHaveText("OAK1");
    const dimensions = await content.locator(".socialPageBody").evaluate((el) => {
      const bounds = el.getBoundingClientRect();
      const spill = [...el.querySelectorAll("*")]
        .filter((n) => n.getClientRects().length)
        .map((n) => ({ n, r: n.getBoundingClientRect() }))
        .filter(({ r }) => r.left < bounds.left - 1 || r.right > bounds.right + 1)
        .map(({ n, r }) => ({
          tag: n.tagName,
          cls: n.getAttribute("class"),
          aria: n.getAttribute("aria-hidden"),
          vis: globalThis.getComputedStyle(n).visibility,
          left: Math.round(r.left - bounds.left),
          right: Math.round(r.right - bounds.left),
          parent: n.parentElement?.outerHTML.slice(0, 200),
        }));
      const raw = el.scrollWidth;
      const canvases = [
        ...el.querySelectorAll("canvas[data-lg-canvas][aria-hidden=true]"),
      ].filter((n) => globalThis.getComputedStyle(n).visibility === "hidden");
      const previous = canvases.map((n) => n.style.display);
      canvases.forEach((n) => (n.style.display = "none"));
      const withoutHidden = el.scrollWidth;
      canvases.forEach((n, i) => (n.style.display = previous[i]));
      return { client: el.clientWidth, scroll: raw, withoutHidden, spill };
    });
    console.log("HUB_LAYOUT", JSON.stringify(dimensions));
    // The opted-in Live Glass native worker canvases remain mounted but hidden;
    // their oversized optical boxes may count toward raw scrollWidth. Prove
    // that ONLY those hidden canvases spill and every real layout box fits.
    expect(
      dimensions.spill.every(
        (n) => n.tag === "CANVAS" && n.aria === "true" && n.vis === "hidden",
      ),
    ).toBe(true);
    expect(dimensions.withoutHidden).toBeLessThanOrEqual(dimensions.client + 1);
    await page.screenshot({
      path: info.outputPath(`guild-hub-${width}.png`),
      animations: "disabled",
    });
    await expect(content.getByRole("region", { name: "Guild events" })).toHaveCount(0);
    await expect(content.getByLabel("New post")).toHaveCount(0);
    await content.getByRole("tab", { name: "Feed" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(content.getByRole("tab", { name: "Events" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(content.getByText("No upcoming guild events.")).toBeVisible();
    await expect(content.getByRole("region", { name: "Guild feed" })).toHaveCount(0);
    await expect(content.locator(".socialPageBody")).toHaveJSProperty("scrollLeft", 0);
    await content.getByRole("tab", { name: "Members" }).click();
    await expect(content.getByText("No members", { exact: true })).toBeVisible();
    await content.getByRole("button", { name: "Add Member", exact: true }).click();
    const invite = page.getByRole("dialog", { name: "Add Member" });
    await expect(invite).toBeVisible();
    expect(
      await invite.evaluate((el) => globalThis.getComputedStyle(el).backgroundColor),
    ).toMatch(/^rgb\(/);
    await page.screenshot({
      path: info.outputPath(`guild-add-member-${width}.png`),
      animations: "disabled",
    });
    await expect(
      invite.getByRole("button", { name: "Create One-Time Invitation" }),
    ).toBeVisible();
    await invite.getByRole("button", { name: "Done" }).click();
    await expect(invite).toHaveCount(0);
    await content.getByRole("button", { name: "My Guilds", exact: true }).click();
    await expect(
      content.getByRole("button", { name: "Fixture Guild", exact: true }),
    ).toBeVisible();
    await expect(
      content.getByRole("img", { name: "Primary guild", exact: true }),
    ).toHaveCount(1);
    await content.getByRole("button", { name: "Other Guild", exact: true }).click();
    await expect(content.locator(".guildHubHero h3")).toHaveText("Other Guild");
    await content.getByRole("tab", { name: "Members" }).click();
    await expect(content.getByRole("button", { name: "Add Member" })).toHaveCount(0);
    await content.getByRole("tab", { name: "Feed" }).click();
    await expect(content.getByRole("tab", { name: "Feed" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(content.getByText("No guild activity yet.")).toBeVisible();
    await content.getByRole("button", { name: "Back" }).click();
    await expect(
      page
        .locator("#settingsAccountView")
        .getByRole("button", { name: "Guilds", exact: true }),
    ).toBeVisible();
    expect(writes).toBe(0);
  });
}
