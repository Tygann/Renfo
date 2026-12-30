import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
import { assertRenderedStockText } from "./fixtures/stock-visible-text.js";

async function createPhoto(page, transparent = false) {
  const encoded = await page.evaluate((transparent) => {
    const canvas = globalThis.document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 300;
    if (!transparent) canvas.getContext("2d").fillRect(0, 0, 400, 300);
    canvas.getContext("2d").fillStyle = "#d9ba65";
    canvas.getContext("2d").fillRect(200, 0, 200, 300);
    return canvas.toDataURL("image/png").split(",")[1];
  }, transparent);
  return Buffer.from(encoded, "base64");
}

for (const width of [390, 1280]) {
  test.describe(`avatar editor at ${width}px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await stubMobileApp(page);
      await page.route("**/src/lib/auth.js", (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: `
      let profile = { username: "Tester", role: "user", avatar_url: null };
      export const isAuthConfigured = () => true;
      export const getCurrentSession = async () => ({ user: { id: "owner", email: "owner@example.com" }, access_token: "token" });
      export const getCurrentProfile = async () => profile;
      export const onAuthStateChange = () => {};
      export const signInWithPassword = async () => {};
      export const signOut = async () => {};
      export const signUpWithPassword = async () => {};
      export const updateCurrentProfile = async () => { window.profileSaves = (window.profileSaves || 0) + 1; return profile; };
      export const updateCurrentPassword = async () => {};
      export const updateCurrentEmail = async () => {};
      export const updateCurrentAvatar = async file => {
        if (window.failAvatarUpload) { window.failAvatarUpload = false; throw new Error("Upload unavailable. Try again."); }
        if (file) { const image = await createImageBitmap(file); window.savedAvatarSize = [image.width, image.height]; const canvas = globalThis.document.createElement("canvas"); canvas.width = canvas.height = 256; canvas.getContext("2d").drawImage(image, 0, 0); window.savedAvatarAlpha = canvas.getContext("2d").getImageData(0, 0, 1, 1).data[3]; image.close(); }
        window.avatarSaves = [...(window.avatarSaves || []), file ? file.type : null];
        profile = { ...profile, avatar_url: file ? URL.createObjectURL(file) : null };
        return profile;
      };
    `,
        }),
      );
      await page.goto("/");
      await page.getByRole("button", { name: "Open settings", exact: true }).click();
      await page.getByRole("button", { name: "Open account", exact: true }).click();
      for (const selector of ["#settingsAccountBackBtn", "#settingsAccountEditBtn"]) {
        const control = page.locator(selector);
        await expect(control).toBeVisible();
        await expect(control).toHaveAttribute("data-lg-toolbar-item", "");
        const surface = control.locator("xpath=ancestor::*[@data-lg-toolbar][1]");
        const bounds = await control.boundingBox();
        expect(bounds.width).toBe(width === 390 ? 44 : 36);
        expect(bounds.height).toBe(width === 390 ? 44 : 36);
        await expect
          .poll(
            () =>
              surface.evaluate(
                (node) =>
                  node.hasAttribute("data-lg-entered") ||
                  node.hasAttribute("data-lg-fallback"),
              ),
            { timeout: 20000 },
          )
          .toBe(true);
        const appearance = await control.evaluate((node) => {
          const face = globalThis.getComputedStyle(node, "::before");
          return { source: face.backgroundImage, border: face.borderImageSource };
        });
        expect(appearance.source).toBe("none");
        expect(appearance.border).toBe("none");
      }
    });

    // Theme optical proof and the edit/save journey are independent user
    // states. Give each actual rendered theme its own unchanged 15s test
    // budget rather than exhausting one watchdog before verifying Save.
    for (const scheme of ["dark", "light"]) {
      test(`account Edit label remains readable in ${scheme}`, async ({ page }, info) => {
        await page.emulateMedia({ colorScheme: scheme });
        const edit = page.locator("#settingsAccountEditBtn");
        await expect(edit).toHaveAttribute("data-lg-toolbar-item", "");
        const optical = edit.locator("xpath=ancestor::*[@data-lg-toolbar][1]");
        await expect(optical).toHaveAttribute("data-lg-toolbar", "");
        await expect(optical).toHaveAttribute("data-lg-appearance", scheme);
        await assertRenderedStockText(
          page,
          "#settingsAccountEditBtn",
          info,
          "stock-edit-label-" + scheme,
        );
        await page.locator("#settingsAccountView .settingsPageHeader").screenshot({
          path: info.outputPath("account-toolbar-" + scheme + ".png"),
          animations: "disabled",
        });
      });
    }

    test("avatar editing follows account Edit Mode", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await expect(page.locator("html")).toHaveAttribute("data-effective-theme", "light");
      await expect(
        page
          .locator("#settingsAccountEditBtn")
          .locator("xpath=ancestor::*[@data-lg-toolbar][1]"),
      ).toHaveAttribute("data-lg-appearance", "light");
      const editPhoto = page.getByRole("button", {
        name: "Edit profile photo",
        exact: true,
      });
      await expect(editPhoto).toBeHidden();
      await expect(page.locator("#avatarFile")).toBeHidden();
      const hero = page.locator('[data-avatar-host="hero"]');
      const heroBeforeEdit = await hero.boundingBox();
      const title = await page.locator("#settingsAccountTitle").boundingBox();
      expect(
        Math.abs(heroBeforeEdit.x + heroBeforeEdit.width / 2 - title.x - title.width / 2),
      ).toBeLessThan(2);
      await page.getByRole("button", { name: "Edit account", exact: true }).click();
      const heroInEdit = await hero.boundingBox();
      expect(heroInEdit.y).toBeCloseTo(heroBeforeEdit.y, 0);
      await expect(page.locator("#settingsAccountView #authUserRole")).toHaveCount(0);
      await page
        .getByRole("button", { name: "Save account changes", exact: true })
        .click();
      await expect(page.locator("#authStatus")).toBeHidden();
      expect(await page.evaluate(() => globalThis.profileSaves || 0)).toBe(0);
      await page.getByRole("button", { name: "Edit account", exact: true }).click();
      await expect(editPhoto).toBeVisible();
      await expect(
        page
          .locator("#settingsAccountView")
          .getByRole("button", { name: "Friends", exact: true }),
      ).toHaveCount(0);
      await expect(page.locator("#authAccountUsername")).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(editPhoto).toBeFocused();
      await expect(editPhoto).toHaveCSS("opacity", "1");
      await expect(
        page.getByRole("button", { name: "Choose photo", exact: true }),
      ).toHaveCount(0);
      await expect(page.locator("[data-avatar-remove]")).toBeHidden();
    });

    for (const transparent of [false, true]) {
      test(`crops, uploads and removes ${transparent ? "transparent" : "opaque"} photos`, async ({
        page,
      }, testInfo) => {
        await page.getByRole("button", { name: "Edit account", exact: true }).click();
        const editPhoto = page.getByRole("button", {
          name: "Edit profile photo",
          exact: true,
        });
        await expect(editPhoto).toBeVisible();
        await expect(page.locator("#authAccountUsername")).toBeFocused();
        const png = await createPhoto(page, transparent);
        if (transparent) {
          // Replace an existing uploaded photo, without repeating its crop-control flow.
          await page.locator("#avatarFile").setInputFiles({
            name: "original.png",
            mimeType: "image/png",
            buffer: await createPhoto(page),
          });
          await expect(page.locator("[data-avatar-crop]")).toBeVisible();
          await page.getByRole("button", { name: "Save", exact: true }).click();
          await expect(page.locator("[data-avatar-crop]")).toBeHidden();
          await expect(
            page.locator('[data-avatar-host="hero"] .avatarPhoto'),
          ).toBeVisible();
        }
        const picker = page.waitForEvent("filechooser");
        await editPhoto.click();
        await (
          await picker
        ).setFiles({
          name: "photo.png",
          mimeType: "image/png",
          buffer: png,
        });
        await expect(page.locator("[data-avatar-crop]")).toBeVisible();
        await expect(page.locator("#authModal")).toHaveAttribute("inert", "");
        // The stock scene is the single new app wrapper. The modal must still
        // be a top-level sibling of settings, not a descendant of its inert subtree.
        await expect(
          page.locator("#renfoReactRoot > .renfoGlassScene > #avatarCropModal"),
        ).toBeVisible();
        await expect(page.locator("#authModal #avatarCropModal")).toHaveCount(0);
        await expect(
          page.getByRole("dialog", { name: "Adjust Photo", exact: true }),
        ).toBeVisible();
        await expect(page.locator("#settingsAccountEditBtn")).toBeDisabled();
        for (let step = 0; step < 4; step++)
          await page.getByRole("button", { name: "Zoom in", exact: true }).click();
        await expect(page.locator("[data-avatar-zoom-value]")).toHaveText("200%");
        const preview = page
          .locator("#avatarCropModal")
          .getByLabel("Position photo", { exact: true });
        await expect(preview).toHaveAttribute("data-avatar-canvas", "");
        expect(
          await preview.evaluate((canvas) => ({
            width: canvas.width,
            height: canvas.height,
            ignored: Boolean(canvas.closest("[data-lg-ignore]")),
            decoration: canvas.hasAttribute("data-lg-canvas"),
            hasDrawingContext: Boolean(canvas.getContext("2d")),
          })),
        ).toEqual({
          width: 512,
          height: 512,
          ignored: true,
          decoration: false,
          hasDrawingContext: true,
        });
        const before = await page
          .locator("#avatarCropModal")
          .getByLabel("Position photo", { exact: true })
          .evaluate((canvas) => canvas.toDataURL());
        await page
          .locator("#avatarCropModal")
          .getByLabel("Position photo", { exact: true })
          .focus();
        await page.keyboard.press("ArrowRight");
        expect(
          await page
            .locator("#avatarCropModal")
            .getByLabel("Position photo", { exact: true })
            .evaluate((canvas) => canvas.toDataURL()),
        ).not.toBe(before);
        const corner = page.getByRole("button", {
          name: "Adjust crop from bottom right",
          exact: true,
        });
        const cornerBounds = await corner.boundingBox();
        await page.mouse.move(
          cornerBounds.x + cornerBounds.width / 2,
          cornerBounds.y + cornerBounds.height / 2,
        );
        await page.mouse.down();
        await page.mouse.move(
          cornerBounds.x + cornerBounds.width / 2 - 20,
          cornerBounds.y + cornerBounds.height / 2 - 20,
        );
        await page.mouse.up();
        await expect(page.locator("[data-avatar-zoom-value]")).not.toHaveText("200%");
        await page.getByRole("button", { name: "Save", exact: true }).focus();
        await page.keyboard.press("Tab");
        await expect(
          page.getByRole("button", { name: "Close photo editor", exact: true }),
        ).toBeFocused();
        const bounds = await preview.boundingBox();
        await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
        await page.mouse.down();
        await page.mouse.move(
          bounds.x + bounds.width / 2 - 30,
          bounds.y + bounds.height / 2,
        );
        await page.mouse.up();
        if (!transparent)
          await page.screenshot({ path: testInfo.outputPath("avatar-crop.png") });
        if (!transparent) {
          await page.evaluate(() => {
            globalThis.failAvatarUpload = true;
          });
          await page.getByRole("button", { name: "Save", exact: true }).click();
          await expect(page.locator("[data-avatar-error]")).toHaveText(
            "Upload unavailable. Try again.",
          );
          await expect(page.locator("[data-avatar-crop]")).toBeVisible();
        }
        await page.getByRole("button", { name: "Save", exact: true }).click();
        await expect(page.locator("[data-avatar-crop]")).toBeHidden();
        expect(await page.evaluate(() => globalThis.savedAvatarSize)).toEqual([256, 256]);
        if (transparent)
          expect(await page.evaluate(() => globalThis.savedAvatarAlpha)).toBe(0);
        await expect(
          page.locator('[data-avatar-host="hero"] .avatarPhoto'),
        ).toBeVisible();
        const toolbarAvatar = page.locator(
          '#accountOpenBtn [data-avatar-host="account"]',
        );
        const toolbarPhoto = await toolbarAvatar.locator(".avatarPhoto").boundingBox();
        const avatarContent = await toolbarAvatar.boundingBox();
        const toolbarButton = await page.locator("#accountOpenBtn").boundingBox();
        expect(avatarContent.width).toBe(32);
        expect(avatarContent.height).toBe(32);
        expect(toolbarPhoto.width).toBeCloseTo(avatarContent.width, 0);
        expect(toolbarPhoto.height).toBeCloseTo(avatarContent.height, 0);
        expect(toolbarPhoto.x).toBeCloseTo(avatarContent.x, 0);
        expect(toolbarPhoto.y).toBeCloseTo(avatarContent.y, 0);
        await expect(page.locator("#accountOpenBtn")).toHaveCSS(
          "padding-inline-start",
          "0px",
        );
        await expect(page.locator("#accountOpenBtn")).toHaveCSS(
          "padding-inline-end",
          "0px",
        );
        expect(toolbarButton.width).toBe(width === 390 ? 44 : 36);
        expect(toolbarButton.height).toBe(width === 390 ? 44 : 36);
        expect(toolbarPhoto.x + toolbarPhoto.width / 2).toBeCloseTo(
          toolbarButton.x + toolbarButton.width / 2,
          0,
        );
        expect(toolbarPhoto.y + toolbarPhoto.height / 2).toBeCloseTo(
          toolbarButton.y + toolbarButton.height / 2,
          0,
        );
        await page.screenshot({ path: testInfo.outputPath("account-edit.png") });
        await page.getByRole("button", { name: "Remove photo", exact: true }).click();
        await expect(page.locator('[data-avatar-host="hero"] .avatarPhoto')).toHaveCount(
          0,
        );
        await expect(page.locator('[data-avatar-host="hero"] .avatarInitial')).toHaveText(
          "T",
        );
        await expect(
          page.locator('[data-avatar-host="hero"] .avatarInitial'),
        ).toBeVisible();
        expect(await page.evaluate(() => globalThis.avatarSaves)).toEqual(
          transparent ? ["image/png", "image/png", null] : ["image/png", null],
        );
      });
    }

    test("resets and cancels crops without saving", async ({ page }) => {
      await page.getByRole("button", { name: "Edit account", exact: true }).click();
      const editPhoto = page.getByRole("button", {
        name: "Edit profile photo",
        exact: true,
      });
      const png = await createPhoto(page);
      await expect(editPhoto).toBeVisible();
      await expect(
        page
          .locator("#settingsAccountView")
          .getByRole("button", { name: "Friends", exact: true }),
      ).toHaveCount(0);
      await expect(page.locator("#authAccountUsername")).toBeFocused();
      await page
        .locator("#avatarFile")
        .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
      await expect(page.locator("[data-avatar-crop]")).toBeVisible();
      const cropPreview = page
        .locator("#avatarCropModal")
        .getByLabel("Position photo", { exact: true });
      const initialCrop = await cropPreview.evaluate((canvas) => canvas.toDataURL());
      await expect(
        page.getByRole("button", { name: "Reset crop", exact: true }),
      ).toBeDisabled();
      const panel = page.getByRole("dialog", { name: "Adjust Photo", exact: true });
      const initialBounds = await panel.boundingBox();
      await expect(panel.locator("details")).toHaveCount(0);
      for (const direction of ["left", "up", "down", "right"]) {
        await expect(
          page.getByRole("button", { name: "Move photo " + direction, exact: true }),
        ).toBeVisible();
      }
      await page.getByRole("button", { name: "Zoom in", exact: true }).click();
      await page.getByRole("button", { name: "Move photo right", exact: true }).click();
      expect(await cropPreview.evaluate((canvas) => canvas.toDataURL())).not.toBe(
        initialCrop,
      );
      await page.getByRole("button", { name: "Reset crop", exact: true }).click();
      await expect(page.locator("[data-avatar-zoom-value]")).toHaveText("100%");
      expect(await cropPreview.evaluate((canvas) => canvas.toDataURL())).toBe(
        initialCrop,
      );
      await expect(
        page.getByRole("button", { name: "Reset crop", exact: true }),
      ).toBeDisabled();
      expect(await panel.boundingBox()).toEqual(initialBounds);
      expect(await page.evaluate(() => globalThis.avatarSaves || [])).toHaveLength(0);
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(editPhoto).toBeFocused();
      await page
        .locator("#avatarFile")
        .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
      await expect(page.locator("[data-avatar-crop]")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.locator("[data-avatar-crop]")).toBeHidden();
      await expect(editPhoto).toBeFocused();
      await expect(page.locator("#authAccountUsername")).toBeVisible();
      await page.getByRole("button", { name: "Cancel editing", exact: true }).click();
      await expect(editPhoto).toBeHidden();
      await expect(page.locator("[data-avatar-crop]")).toBeHidden();
      await page.getByRole("button", { name: "Edit account", exact: true }).click();
      await expect(page.locator("[data-avatar-crop]")).toBeHidden();
      expect(await page.locator("#avatarFile").inputValue()).toBe("");
    });
  });
}
