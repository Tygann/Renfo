import { expect, test } from "@playwright/test";

test("previews and exports the crop, replaces and removes a photo", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const { createAvatarEditor } = await import("/src/features/avatar-editor.js");
    const original = globalThis.document.getElementById("avatarEditor");
    const root = original.cloneNode(true);
    original.remove();
    root.style.cssText =
      "position: fixed; inset: 0; z-index: 99999; background: white; overflow: auto";
    globalThis.document.body.append(root);
    globalThis.avatarSaves = [];
    createAvatarEditor({
      root,
      status: (message) => {
        globalThis.avatarStatus = message;
      },
      save: async (blob) => {
        globalThis.avatarSaves.push(blob ? { type: blob.type, size: blob.size } : null);
      },
    });
  });
  const encoded = await page.evaluate(() => {
    const canvas = globalThis.document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 300;
    canvas.getContext("2d").fillRect(0, 0, 400, 300);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const png = Buffer.from(encoded, "base64");
  for (let index = 0; index < 2; index++) {
    await page
      .locator("#avatarFile")
      .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
    await expect(page.locator("[data-avatar-crop]")).toBeVisible();
    await page.locator('#avatarEditor input[type="range"]').first().fill("2");
    await page.locator("[data-avatar-save]").click();
    await expect(page.locator("[data-avatar-crop]")).toBeHidden();
  }
  await page.locator("[data-avatar-remove]").click();
  await expect.poll(() => page.evaluate(() => globalThis.avatarSaves.length)).toBe(3);
  const saves = await page.evaluate(() => globalThis.avatarSaves);
  expect(saves[0].type).toBe("image/png");
  expect(saves[0].size).toBeGreaterThan(0);
  expect(saves[2]).toBeNull();
});
