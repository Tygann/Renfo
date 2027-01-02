import { expect, test } from "@playwright/test";
import { enterGuild, gid } from "./fixtures/guild-activity.js";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGPcIqfBgA0wYRUdtBIAyPABCi7ZGdUAAAAASUVORK5CYII=",
  "base64",
);
const webp = Buffer.from(
  "UklGRjgAAABXRUJQVlA4ICwAAACQAQCdASoIAAgAAUAmJaACdLoAA5gA/vNpl9ahGHM5v/tof/rQ//Wh/2QAAA==",
  "base64",
);
test("Guild photo upload and post retry independently, one post, authenticated read and revoked access", async ({
  page,
}) => {
  test.setTimeout(45000);
  let photoId = null,
    uploads = 0,
    writes = 0,
    postId = null,
    receipt = null,
    item = null,
    reads = 0,
    removed = false;
  await page.route("**/api/guild-photo?*", (r) => {
    expect(r.request().method()).toBe("POST");
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    const url = new URL(r.request().url());
    expect(url.searchParams.get("guildId")).toBe(gid);
    photoId ??= url.searchParams.get("photoId");
    expect(url.searchParams.get("photoId")).toBe(photoId);
    expect(r.request().postDataBuffer()).toEqual(png);
    uploads++;
    if (uploads === 1)
      return r.fulfill({
        status: 503,
        json: { message: "Fixture photo upload interrupted" },
      });
    return r.fulfill({ json: { ok: true, id: photoId } });
  });
  await page.route("**/api/guild-photo/*", (r) => {
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    expect(new URL(r.request().url()).pathname).toBe("/api/guild-photo/" + photoId);
    reads++;
    return removed
      ? r.fulfill({ status: 404, json: { message: "Photo unavailable." } })
      : r.fulfill({
          body: webp,
          headers: {
            "Content-Type": "image/webp",
            "Content-Length": String(webp.length),
            "Cache-Control": "private, no-store",
          },
        });
  });
  await page.route("**/api/guild-feed", (r) => {
    const b = r.request().postDataJSON();
    if (removed)
      return r.fulfill({ status: 404, json: { message: "This item is unavailable." } });
    if (b.op === "list") return r.fulfill({ json: { items: item ? [item] : [] } });
    if (b.op === "create") {
      writes++;
      postId ??= b.itemId;
      receipt ??= b.requestId;
      expect(b.itemId).toBe(postId);
      expect(b.requestId).toBe(receipt);
      expect(b.photoId).toBe(photoId);
      expect(b.body).toBe("Fixture faire photo");
      item = {
        id: postId,
        authorId: "owner",
        username: "Fixture",
        kind: "post",
        body: b.body,
        createdAt: "2027-01-01T00:00:00Z",
        revision: 1,
        canEdit: true,
        canDelete: true,
        canPin: true,
        pinned: false,
        photoId,
      };
      if (writes === 1)
        return r.fulfill({
          status: 503,
          json: { message: "Fixture photo post interrupted" },
        });
      return r.fulfill({ json: { ok: true, id: postId } });
    }
    return r.fulfill({ status: 599, json: {} });
  });
  await page.route("**/api/guild-events", (r) => r.fulfill({ json: { items: [] } }));
  await enterGuild(page);
  const feed = page.getByRole("region", { name: "Guild feed" });
  await expect(feed.getByText("No guild activity yet.")).toBeVisible();
  await feed.getByRole("button", { name: "New Post", exact: true }).click();
  const composer = page.getByRole("dialog", { name: "New Post", exact: true });
  await composer.getByLabel("New post").fill("Fixture faire photo");
  await composer.getByLabel("Add Photo").setInputFiles({
    name: "invalid.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("invalid"),
  });
  await expect(
    composer.getByText("Choose a JPEG, PNG, or WebP photo up to 5 MB."),
  ).toBeVisible();
  expect(uploads).toBe(0);
  await composer
    .getByLabel("Add Photo")
    .setInputFiles({ name: "fixture.png", mimeType: "image/png", buffer: png });
  await expect(composer.getByRole("img", { name: "Attached photo" })).toBeVisible();
  const post = composer.getByRole("button", { name: "Post", exact: true });
  await post.click();
  await expect(composer.getByText("Fixture photo upload interrupted")).toBeVisible();
  expect(writes).toBe(0);
  // Dev suspends its private social surface while backgrounded. Restore
  // only the user-picked in-memory file after fresh Guild authorization.
  await page.evaluate(() => {
    Object.defineProperty(globalThis.document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    globalThis.document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(composer).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(globalThis.document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    globalThis.document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(composer.getByLabel("New post")).toHaveValue("Fixture faire photo");
  await expect(composer.getByRole("img", { name: "Attached photo" })).toBeVisible();
  expect(uploads).toBe(1);
  await post.click();
  await expect(composer.getByText("Fixture photo post interrupted")).toBeVisible();
  expect(uploads).toBe(2);
  await expect(post).toBeDisabled();
  await composer.getByRole("button", { name: "Retry same update" }).click();
  const picture = feed.getByRole("img", { name: "Guild post photo" });
  await feed.locator(".guildPrivatePhoto").scrollIntoViewIfNeeded();
  await expect(picture).toBeVisible();
  await expect(picture).toHaveAttribute("src", /^blob:/);
  await expect(feed.locator(".guildPrivatePhoto")).toHaveCSS("display", "grid");
  await expect(feed.locator(".guildPrivatePhoto")).toHaveCSS("aspect-ratio", "4 / 3");
  await expect(picture).toHaveCSS("object-fit", "contain");
  expect(uploads).toBe(2);
  expect(writes).toBe(2);
  expect(reads).toBeGreaterThanOrEqual(1);
  await expect(feed.getByText("Fixture faire photo", { exact: true })).toHaveCount(1);
  await expect(composer.getByRole("img", { name: "Attached photo" })).toHaveCount(0);
  removed = true;
  await feed.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(feed.getByText("This item is unavailable.")).toBeVisible();
  await expect(picture).toHaveCount(0);
});
