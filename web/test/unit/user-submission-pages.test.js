import { afterEach, expect, it, vi } from "vitest";
import {
  fetchUserFestivalCreates,
  fetchUserFestivalEdits,
} from "../../src/features/submission-api.js";
afterEach(() => vi.unstubAllGlobals());
it.each([fetchUserFestivalCreates, fetchUserFestivalEdits])(
  "loads all user submission pages for accurate status counts",
  async (fetchItems) => {
    const first = Array.from({ length: 100 }, (_, id) => ({ id }));
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(first)))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 100 }])));
    vi.stubGlobal("fetch", fetch);
    expect(await fetchItems(async () => "token")).toHaveLength(101);
    expect(
      new URL(fetch.mock.calls[0][0], "https://renfo.app").searchParams.get("offset"),
    ).toBe("0");
    expect(
      new URL(fetch.mock.calls[1][0], "https://renfo.app").searchParams.get("offset"),
    ).toBe("100");
  },
);
