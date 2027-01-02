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
  await feed.getByLabel("New post").fill("Fixture announcement");
  await feed.getByRole("button", { name: "Post", exact: true }).click();
  await expect(feed.getByText("Connection interrupted")).toBeVisible();
  await expect(feed.getByRole("button", { name: "Post", exact: true })).toBeDisabled();
  await feed.getByRole("button", { name: "Retry same update" }).click();
  await expect(feed.getByText("Fixture announcement", { exact: true })).toBeVisible();
  await expect(feed.getByLabel("New post")).toHaveValue("");
  expect(writes).toBe(2);
  removed = true;
  await feed.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(feed.getByText("This item is unavailable.")).toBeVisible();
  await expect(feed.getByText("Fixture announcement", { exact: true })).toHaveCount(0);
});

test("Guild feed reactions confirm changes, retry same write, and preserve the draft", async ({
  page,
}) => {
  test.setTimeout(45000);
  const item = {
    id: "00000000-0000-4000-8000-000000000099",
    kind: "post",
    authorId: "peer",
    username: "Fixture",
    body: "See you at the faire",
    createdAt: "2027-01-01T08:00:00Z",
    revision: 1,
    pinned: false,
    canEdit: false,
    canDelete: false,
    canPin: false,
  };
  let mine = null,
    writes = 0,
    initial = null,
    denied = false;
  await page.route("**/api/guild-feed", (r) => {
    const b = r.request().postDataJSON();
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    expect(b.guildId).toBe(gid);
    if (denied)
      return r.fulfill({ status: 404, json: { message: "This item is unavailable." } });
    if (b.op === "list")
      return r.fulfill({
        json: {
          items: [
            {
              ...item,
              reactions: {
                like: mine === "like" ? 1 : 0,
                love: mine === "love" ? 1 : 0,
                cheer: mine === "cheer" ? 1 : 0,
                mine,
              },
            },
          ],
        },
      });
    if (b.op === "react") {
      writes++;
      expect(b.itemId).toBe(item.id);
      if (writes === 1) {
        initial = b.requestId;
        mine = b.reaction;
        return r.fulfill({ status: 503, json: { message: "Connection interrupted" } });
      }
      if (writes === 2) expect(b.requestId).toBe(initial);
      else expect(b.requestId).not.toBe(initial);
      mine = b.reaction === "none" ? null : b.reaction;
      return r.fulfill({ json: { ok: true, id: item.id } });
    }
    return r.fulfill({ status: 599, json: {} });
  });
  await enterGuild(page);
  const feed = page.getByRole("region", { name: "Guild feed" });
  const like = feed.getByRole("button", { name: "Like", exact: true });
  const love = feed.getByRole("button", { name: "Love", exact: true });
  await expect(like).toHaveAttribute("aria-pressed", "false");
  await feed.getByLabel("New post").fill("Unsent draft");
  await like.click();
  await expect(feed.getByText("Connection interrupted")).toBeVisible();
  await expect(love).toBeDisabled();
  await feed.getByRole("button", { name: "Retry same update" }).click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like).toContainText("1");
  await expect(feed.getByLabel("New post")).toHaveValue("Unsent draft");
  await love.click();
  await expect(love).toHaveAttribute("aria-pressed", "true");
  await expect(like).toHaveAttribute("aria-pressed", "false");
  await love.click();
  await expect(love).toHaveAttribute("aria-pressed", "false");
  expect(writes).toBe(4);
  denied = true;
  await feed.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(feed.getByText("This item is unavailable.")).toBeVisible();
  await expect(like).toHaveCount(0);
});
