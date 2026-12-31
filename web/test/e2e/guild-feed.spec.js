import { expect, test } from "@playwright/test";
import { enterGuild, gid } from "./fixtures/guild-activity.js";
test("Guild feed actual entry retries one request, posts once and clears content on membership loss", async ({
  page,
}) => {
  test.setTimeout(45000);
  let writes = 0,
    first = null,
    item = null,
    removed = false;
  await page.route("**/api/guild-feed", (r) => {
    const b = r.request().postDataJSON();
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    expect(b.guildId).toBe(gid);
    if (removed)
      return r.fulfill({ status: 404, json: { message: "This item is unavailable." } });
    if (b.op === "list") return r.fulfill({ json: { items: item ? [item] : [] } });
    if (b.op === "create") {
      writes++;
      first ??= b.requestId;
      expect(b.requestId).toBe(first);
      item = {
        id: b.itemId,
        kind: "post",
        authorId: "owner",
        username: "Fixture",
        body: b.body,
        createdAt: "2026-12-29T16:00:00Z",
        revision: 1,
        pinned: false,
        canEdit: true,
        canDelete: true,
        canPin: true,
      };
      if (writes === 1)
        return r.fulfill({ status: 503, json: { message: "Connection interrupted" } });
      return r.fulfill({ json: { ok: true, id: b.itemId } });
    }
    return r.fulfill({ status: 599, json: {} });
  });
  await enterGuild(page);
  const feed = page.getByRole("region", { name: "Guild feed" });
  await expect(feed.getByText("No guild activity yet.")).toBeVisible();
  await expect(feed.getByLabel("New post")).toHaveCount(0);
  await feed.getByRole("button", { name: "New Post", exact: true }).click();
  const composer = page.getByRole("dialog", { name: "New Post", exact: true });
  await expect(composer).toBeVisible();
  await composer.getByLabel("New post").fill("Fixture announcement");
  await composer.getByRole("button", { name: "Post", exact: true }).click();
  await expect(composer.getByText("Connection interrupted")).toBeVisible();
  await expect(
    composer.getByRole("button", { name: "Post", exact: true }),
  ).toBeDisabled();
  await composer.getByRole("button", { name: "Retry same update" }).click();
  await expect(feed.getByText("Fixture announcement", { exact: true })).toBeVisible();
  await expect(composer).toHaveCount(0);
  await feed.getByRole("button", { name: "New Post", exact: true }).click();
  await expect(composer.getByLabel("New post")).toHaveValue("");
  await composer.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(writes).toBe(2);
  removed = true;
  await feed.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(feed.getByText("This item is unavailable.")).toBeVisible();
  await expect(feed.getByText("Fixture announcement", { exact: true })).toHaveCount(0);
});
