import { expect, it } from "vitest";
import {
  parseDirectoryResponse,
  directoryCursor,
  isDirectoryMutation,
  normalizeDirectoryQuery,
  DirectoryError,
} from "../../src/ui/account/GuildDirectoryApi";
const id = "00000000-0000-4000-8000-000000000001",
  requestId = "00000000-0000-4000-8000-000000000002";
const card = {
  id,
  name: "Fixture Guild",
  tag: "FIX1",
  crest: "oak",
  emblemColor: "forest",
  emblemShape: "shield",
  memberCount: 3,
} as const;
it("projects only authenticated directory card fields and rejects malformed/duplicate pages", () => {
  const result = parseDirectoryResponse(
    { op: "search", query: "" },
    {
      items: [{ ...card, ownerId: id, email: "private", description: "not list data" }],
      hasMore: false,
    },
  );
  expect(result).toEqual({ items: [card], hasMore: false });
  expect(() =>
    parseDirectoryResponse(
      { op: "search", query: "" },
      { items: [card, card], hasMore: false },
    ),
  ).toThrow();
  expect(() =>
    parseDirectoryResponse(
      { op: "search", query: "" },
      { items: [{ ...card, memberCount: -1 }], hasMore: false },
    ),
  ).toThrow();
  expect(() =>
    parseDirectoryResponse(
      { op: "search", query: "" },
      { items: [{ ...card, tag: "BAD!" }], hasMore: false },
    ),
  ).toThrow();
  expect(() =>
    parseDirectoryResponse({ op: "search", query: "" }, { items: [card], hasMore: true }),
  ).toThrow();
});
it("accepts only scoped detail, queue and personal request cursor shapes", () => {
  const createdAt = "2027-01-01T00:00:00Z";
  const detail = parseDirectoryResponse(
    { op: "detail", guildId: id },
    { guild: { ...card, description: "A guild", members: [id] }, joinRequestId: null },
  );
  expect(detail).toEqual({
    guild: { ...card, description: "A guild" },
    joinRequestId: null,
  });
  expect(() =>
    parseDirectoryResponse(
      { op: "detail", guildId: requestId },
      { guild: { ...card, description: "A guild" }, joinRequestId: null },
    ),
  ).toThrow();
  const own = parseDirectoryResponse(
    { op: "my_requests" },
    {
      items: [
        {
          joinRequestId: requestId,
          createdAt,
          guild: { ...card, description: "not list data" },
        },
      ],
      hasMore: false,
    },
  );
  expect(own.items[0].guild).toEqual(card);
  expect(directoryCursor(own.items[0])).toBe(requestId);
  const pending = parseDirectoryResponse(
    { op: "pending", guildId: id },
    {
      items: [
        {
          joinRequestId: requestId,
          applicantId: id,
          username: "Applicant",
          createdAt,
          email: "private",
        },
      ],
      hasMore: false,
    },
  );
  expect(pending.items[0]).toEqual({
    joinRequestId: requestId,
    applicantId: id,
    username: "Applicant",
    createdAt,
  });
  expect(() =>
    parseDirectoryResponse(
      { op: "pending", guildId: id },
      {
        items: [
          {
            joinRequestId: requestId,
            applicantId: id,
            username: "private@example.com",
            createdAt,
          },
        ],
        hasMore: false,
      },
    ),
  ).toThrow();
  expect(directoryCursor(card)).toBe(id);
});
it("mutation acknowledgement and explicit owner consent fail closed", () => {
  expect(isDirectoryMutation({ op: "search", query: "" })).toBe(false);
  expect(isDirectoryMutation({ op: "request", guildId: id, requestId })).toBe(true);
  expect(
    parseDirectoryResponse({ op: "visibility", guildId: id }, { discoverable: false }),
  ).toEqual({ discoverable: false });
  expect(() =>
    parseDirectoryResponse({ op: "visibility", guildId: id }, { discoverable: null }),
  ).toThrow();
  expect(
    parseDirectoryResponse(
      { op: "request", guildId: id, requestId },
      { ok: true, guildId: id },
    ),
  ).toEqual({ ok: true, guildId: id });
  expect(() =>
    parseDirectoryResponse(
      { op: "request", guildId: id, requestId },
      { ok: true, guildId: requestId },
    ),
  ).toThrow();
  expect(new DirectoryError("Unavailable", 404).status).toBe(404);
});
it("normalizes literal case-insensitive directory query without wildcard rewriting", () => {
  expect(normalizeDirectoryQuery("  Oak %_ ")).toBe("oak %_");
  expect(normalizeDirectoryQuery(" ")).toBe("");
  expect(normalizeDirectoryQuery("x".repeat(81))).toBeNull();
  expect(normalizeDirectoryQuery("bad\ntext")).toBeNull();
});
