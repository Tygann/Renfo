import { normalizeReviewFilter, getReviewedSubmissions } from "./review.js";

export function filterReviewQueue(items, filter) {
  const status = normalizeReviewFilter(filter);
  return status === "reviewed"
    ? getReviewedSubmissions(items)
    : status === "pending"
      ? items.filter((item) => item.status === "pending")
      : status === "approved" || status === "rejected"
        ? items.filter((item) => item.status === status)
        : items;
}

export function createReviewQueueCache() {
  let owner;
  let items = null;
  let generation = 0;
  return {
    clear() {
      owner = undefined;
      items = null;
      generation++;
    },
    read(userId) {
      return owner === userId ? items : null;
    },
    async refresh(userId, fetchQueue) {
      const current = ++generation;
      if (owner !== userId) {
        owner = userId;
        items = null;
      }
      const next = await fetchQueue();
      if (owner !== userId || current !== generation) return null;
      items = next;
      return items;
    },
  };
}
