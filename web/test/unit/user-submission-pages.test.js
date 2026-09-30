import { afterEach, expect, it, vi } from "vitest";
import {
  fetchAdminFestivalCreates,
  fetchAdminFestivalEdits,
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

const readers = [
  fetchUserFestivalCreates,
  fetchUserFestivalEdits,
  fetchAdminFestivalCreates,
  fetchAdminFestivalEdits,
];
it.each(readers)("stops repeated pages instead of looping forever", async (read) => {
  const rows = Array.from({ length: 100 }, (_, id) => ({ id }));
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify(rows)))
    .mockResolvedValueOnce(new Response(JSON.stringify(rows)));
  vi.stubGlobal("fetch", fetch);
  await expect(read(async () => "token")).rejects.toThrow("stopped making progress");
  expect(fetch).toHaveBeenCalledTimes(2);
});
it.each(readers)("permits overlapping pages that make progress", async (read) => {
  const rows = Array.from({ length: 100 }, (_, id) => ({ id }));
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(rows)))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 99 }, { id: 100 }]))),
  );
  expect(await read(async () => "token")).toHaveLength(101);
});
it.each(readers)("rejects rows without a usable identifier", async (read) => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValueOnce(new Response(JSON.stringify([{}]))),
  );
  await expect(read(async () => "token")).rejects.toThrow(
    "Invalid submission identifier",
  );
});
