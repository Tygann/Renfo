import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

for (const { name, viewport, hasTouch } of [
  { name: "desktop", viewport: { width: 1280, height: 844 }, hasTouch: false },
  { name: "touch", viewport: { width: 390, height: 844 }, hasTouch: true },
]) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch });
    test("settings profile and ordinary trailing carets use centered slots and retain navigation", async ({
      page,
    }, info) => {
      await page.route("**/api/**", (route) =>
        route.fulfill({ contentType: "application/json", body: "{}" }),
      );
      await stubMobileApp(page);
      await page.route("**/src/lib/auth.js", (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: `
            export const isAuthConfigured = () => true;
            export const getCurrentSession = async () => null;
            export const getCurrentProfile = async () => null;
            export const onAuthStateChange = () => {};
            export const signInWithPassword = async () => {};
            export const signOut = async () => {};
            export const signUpWithPassword = async () => {};
            export const updateCurrentAvatar = async () => {};
            export const updateCurrentProfile = async () => {};
            export const updateCurrentEmail = async () => {};
            export const updateCurrentPassword = async () => {};
          `,
        }),
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await page.locator("#list .rowTitle").first().waitFor();
      await page.getByRole("button", { name: "Open settings" }).click();
      const profile = page.getByRole("button", { name: "Open account", exact: true });
      const ordinary = page.locator("#settingsAboutBtn");
      await expect(profile).toBeEnabled();
      await expect(ordinary).toBeVisible();

      async function measure(row) {
        return row.locator(".settingsChevron").evaluate((slot) => {
          const icon = slot.querySelector("svg");
          const a = slot.getBoundingClientRect();
          const b = icon.getBoundingClientRect();
          const c = slot.parentElement.getBoundingClientRect();
          return {
            shared: slot.classList.contains("panelRowTrailing"),
            display: globalThis.getComputedStyle(slot).display,
            align: globalThis.getComputedStyle(slot).alignItems,
            justify: globalThis.getComputedStyle(slot).justifyContent,
            slot: [a.width, a.height],
            icon: [b.width, b.height],
            x: b.left + b.width / 2 - a.left - a.width / 2,
            y: b.top + b.height / 2 - a.top - a.height / 2,
            rowY: b.top + b.height / 2 - c.top - c.height / 2,
            artwork: icon.getAttribute("data-phosphor-icon"),
            weight: icon.getAttribute("data-phosphor-weight"),
            viewBox: icon.getAttribute("viewBox"),
          };
        });
      }
      for (const [row, width, glyph] of [
        [profile, 24, 24],
        [ordinary, 20, 18],
      ]) {
        await expect
          .poll(async () => {
            const m = await measure(row);
            return {
              shared: m.shared,
              flex: ["flex", "inline-flex"].includes(m.display),
              align: m.align,
              justify: m.justify,
              slot: m.slot,
              icon: m.icon,
              centered: Math.max(Math.abs(m.x), Math.abs(m.y), Math.abs(m.rowY)) <= 0.1,
              artwork: m.artwork,
              weight: m.weight,
              viewBox: m.viewBox,
            };
          })
          .toEqual({
            shared: true,
            flex: true,
            align: "center",
            justify: "center",
            slot: [width, width],
            icon: [glyph, glyph],
            centered: true,
            artwork: "caret-right",
            weight: "regular",
            viewBox: "0 0 256 256",
          });
      }
      console.log(
        name,
        "profile",
        await measure(profile),
        "ordinary",
        await measure(ordinary),
      );
      await page.screenshot({ path: info.outputPath("settings-centered-carets.png") });

      // Exercise the real account navigation, not a synthetic event.
      if (hasTouch) await profile.tap();
      else {
        await profile.focus();
        await expect(profile).toBeFocused();
        await profile.press("Enter");
      }
      await expect(page.locator("#settingsAccountView")).toBeVisible();
      const back = page.locator("#settingsAccountBackBtn");
      if (hasTouch) await back.tap();
      else await back.press("Enter");
      await expect(profile).toBeVisible();
      if (hasTouch) await ordinary.tap();
      else await ordinary.press("Enter");
      await expect(page.locator("#settingsAboutView")).toBeVisible();
    });
  });
}
