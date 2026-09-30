import { describe, expect, it, vi, afterEach } from "vitest";
import {
  openingToForm,
  readAllPages,
  submitSchedule,
} from "../../src/features/schedule-api.js";
import { renderScheduleProposal } from "../../src/features/schedule-review.js";
import { createScheduleComparisonReader } from "../../src/features/schedule-review.js";
afterEach(() => vi.unstubAllGlobals());
describe("schedule client", () => {
  it("shares comparison reads within a render and obtains fresh versions for the next render", async () => {
    const fetch = vi
      .fn()
      .mockImplementation(
        async () =>
          new Response(
            JSON.stringify({ items: [], nextOffset: null, scheduleVersion: 1 }),
          ),
      );
    vi.stubGlobal("fetch", fetch);
    const reader = createScheduleComparisonReader();
    await Promise.all([reader.readFestivalSeasons(1), reader.readFestivalSeasons(1)]);
    expect(fetch).toHaveBeenCalledTimes(1);
    await createScheduleComparisonReader().readFestivalSeasons(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("reads every page and refuses a looping cursor", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({ items: [1], nextOffset: 100 })
      .mockResolvedValueOnce({ items: [2], nextOffset: null });
    expect((await readAllPages(request, "/api/test")).items).toEqual([1, 2]);
    await expect(
      readAllPages(async () => ({ items: [], nextOffset: 0 }), "/api/test"),
    ).rejects.toThrow("pagination");
  });
  it("preserves IDs, unknown hours, cancellation and theme details", () => {
    const mapped = openingToForm({
      id: 7,
      opening_time: null,
      event_status: "cancelled",
      theme_description: "A cancelled weekend",
    });
    expect(mapped).toMatchObject({
      id: 7,
      openingTime: null,
      status: "cancelled",
      themeDescription: "A cancelled weekend",
    });
  });
  it("sends a caller-owned idempotency key with user authentication", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{"id":"saved"}'));
    vi.stubGlobal("fetch", fetch);
    await submitSchedule(async () => "user-token", { festivalId: 1 }, "retry-key");
    expect(fetch.mock.calls[0][1].headers).toMatchObject({
      Authorization: "Bearer user-token",
      "Idempotency-Key": "retry-key",
    });
  });
  it("escapes proposal evidence and blocks executable links", () => {
    const html = renderScheduleProposal({
      festival_id: 1,
      proposal: {
        season: {},
        dates: [],
        evidence: [
          {
            url: "javascript:alert(1)",
            excerpt: "<script>bad</script>",
            sourceType: "other",
          },
        ],
      },
    });
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
