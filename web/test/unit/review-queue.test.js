import { expect, it, vi } from "vitest";
import {
  createReviewQueueCache,
  filterReviewQueue,
} from "../../src/features/review-queue.js";

it("switches views from one loaded queue without another request", async () => {
  const cache = createReviewQueueCache();
  const items = ["pending", "approved", "rejected", "withdrawn"].map((status) => ({
    status,
  }));
  const fetchQueue = vi.fn().mockResolvedValue(items);
  await cache.refresh("reviewer", fetchQueue);
  expect(filterReviewQueue(cache.read("reviewer"), "pending")).toEqual([items[0]]);
  expect(filterReviewQueue(cache.read("reviewer"), "reviewed")).toEqual(
    items.slice(1, 3),
  );
  expect(filterReviewQueue(cache.read("reviewer"), "all")).toEqual(items);
  expect(fetchQueue).toHaveBeenCalledTimes(1);
});

it("preserves loaded data during refresh and after failure", async () => {
  const cache = createReviewQueueCache();
  const items = [{ status: "approved" }];
  await cache.refresh("reviewer", async () => items);
  let reject;
  const refresh = cache.refresh(
    "reviewer",
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  expect(cache.read("reviewer")).toEqual(items);
  reject(new Error("Unavailable"));
  await expect(refresh).rejects.toThrow("Unavailable");
  expect(cache.read("reviewer")).toEqual(items);
  expect(cache.read("another reviewer")).toBeNull();
});

it("clears private cache even if a prior owner request is still pending", async () => {
  const cache = createReviewQueueCache();
  let resolve;
  const stale = cache.refresh(
    "old",
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  cache.clear();
  await cache.refresh("new", async () => [{ status: "approved" }]);
  resolve([{ status: "pending" }]);
  expect(await stale).toBeNull();
  expect(cache.read("old")).toBeNull();
  expect(cache.read("new")).toEqual([{ status: "approved" }]);
});
