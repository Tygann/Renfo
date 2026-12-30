import { expect, test } from "vitest";
import { feedPage, mergeFeed, type FeedItem } from "../../src/ui/account/GuildFeed";
const item = {
  id: "a",
  authorId: "b",
  body: "post",
  username: "member",
  createdAt: "2026-12-29T10:00:00Z",
  revision: 1,
  canEdit: true,
  canDelete: true,
  pinned: true,
} satisfies FeedItem;
test("feed cursor follows pinned order and deduplicates retried pages", () => {
  expect(feedPage([item], "g")).toEqual({
    op: "list",
    guildId: "g",
    beforeAt: item.createdAt,
    beforeId: "a",
    beforePinned: true,
  });
  expect(feedPage([item], "g", "p")).toEqual({
    op: "comments",
    guildId: "g",
    postId: "p",
    beforeAt: item.createdAt,
    beforeId: "a",
  });
  expect(mergeFeed([item], [item, { ...item, id: "z" }]).map((p) => p.id)).toEqual([
    "a",
    "z",
  ]);
});
