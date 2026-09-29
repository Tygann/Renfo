import { afterEach, describe, expect, it, vi } from "vitest";
import { findOverlappingReviews } from "../../src/features/bulk-review.js";
import {
  fetchAdminFestivalEdits,
  fetchAdminFestivalCreates,
} from "../../src/features/submission-api.js";

afterEach(() => vi.unstubAllGlobals());

describe("complete review queue", () => {
  for (const [type, fetchQueue] of [
    ["edits", fetchAdminFestivalEdits],
    ["creates", fetchAdminFestivalCreates],
  ]) {
    it(`loads every page of ${type}, including an exact page boundary`, async () => {
      const rows = Array.from({ length: 200 }, (_, id) => ({ id }));
      const urls = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url) => {
          urls.push(url);
          const params = new URL(url, "https://renfo.app").searchParams;
          const offset = Number(params.get("offset"));
          return new Response(JSON.stringify(rows.slice(offset, offset + 100)));
        }),
      );
      expect(await fetchQueue(async () => "token", "all")).toEqual(rows);
      expect(urls).toHaveLength(3);
      expect(urls[2]).toContain("offset=200");
      expect(urls[0]).toContain("status=all");
    });
  }
  it("fails visibly when a later page fails rather than returning a partial queue", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify(Array.from({ length: 100 }, (_, id) => ({ id })))),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ message: "Unavailable" }), { status: 503 }),
        ),
    );
    await expect(fetchAdminFestivalEdits(async () => "token")).rejects.toThrow(
      "Unavailable",
    );
  });
});

it("detects overlapping listing and schedule proposals across types", () => {
  const edit = { id: "a", submissionType: "edit", festivalId: 7 };
  const schedule = { id: "b", submissionType: "schedule", festival_id: 7 };
  const other = { id: "c", submissionType: "edit", festivalId: 8 };
  expect(findOverlappingReviews([edit, schedule, other])).toEqual([edit, schedule]);
});
