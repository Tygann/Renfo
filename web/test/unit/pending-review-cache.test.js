import { expect, it, vi } from "vitest";
import { createPendingReviewCache } from "../../src/features/pending-review-cache.js";
function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
it("rejects late data after sign-out and a return to the same account", async () => {
  const cache = createPendingReviewCache(60000);
  cache.setOwner("a");
  const slow = deferred();
  const request = cache.load(() => slow.promise);
  await Promise.resolve();
  cache.setOwner(null);
  cache.setOwner("a");
  slow.resolve([1]);
  expect(await request).toBeNull();
  expect(cache.items).toEqual([]);
});
it("does not let an old completion clear another owner's active request", async () => {
  const cache = createPendingReviewCache(60000);
  const a = deferred(),
    b = deferred();
  cache.setOwner("a");
  const old = cache.load(() => a.promise);
  await Promise.resolve();
  cache.setOwner("b");
  const fetchB = vi.fn(() => b.promise);
  const next = cache.load(fetchB);
  await Promise.resolve();
  a.resolve([1]);
  expect(await old).toBeNull();
  const joined = cache.load(fetchB);
  b.resolve([2]);
  expect(await next).toEqual([2]);
  expect(await joined).toEqual([2]);
  expect(fetchB).toHaveBeenCalledOnce();
});
it("a fresh full-queue snapshot takes precedence over a pending count fetch", async () => {
  const cache = createPendingReviewCache(60000);
  cache.setOwner("a");
  const slow = deferred();
  const request = cache.load(() => slow.promise);
  await Promise.resolve();
  cache.replace([2, 3]);
  slow.resolve([1]);
  expect(await request).toBeNull();
  expect(cache.items).toEqual([2, 3]);
});
it("expires cached results and allows retry after a failed read", async () => {
  let now = 0;
  const cache = createPendingReviewCache(60, () => now);
  cache.setOwner("a");
  const fetch = vi
    .fn()
    .mockResolvedValueOnce([1])
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce([2]);
  expect(await cache.load(fetch)).toEqual([1]);
  expect(await cache.load(fetch)).toEqual([1]);
  now = 61;
  await expect(cache.load(fetch)).rejects.toThrow("offline");
  expect(await cache.load(fetch)).toEqual([2]);
  expect(fetch).toHaveBeenCalledTimes(3);
});
