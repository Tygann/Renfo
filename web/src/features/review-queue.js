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
  return {
    read(userId) {
      return owner === userId ? items : null;
    },
    async refresh(userId, fetchQueue) {
      if (owner !== userId) {
        owner = userId;
        items = null;
      }
      const next = await fetchQueue();
      if (owner !== userId) return null;
      items = next;
      return items;
    },
  };
}
