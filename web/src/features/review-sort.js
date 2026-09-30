export function sortReviewSubmissions(items, sort = "newest") {
  const time = (item) => {
    const parsed = Date.parse(
      sort === "reviewed" ? item.reviewedAt || item.createdAt : item.createdAt,
    );
    return Number.isFinite(parsed) ? parsed : 0;
  };
  return [...items].sort(
    (a, b) =>
      (sort === "oldest" ? time(a) - time(b) : time(b) - time(a)) ||
      String(a.id).localeCompare(String(b.id)),
  );
}
const sortKey = "renfo.reviewSort";
export function readReviewSort(storage) {
  try {
    const value = (storage ?? window.localStorage).getItem(sortKey);
    return ["newest", "oldest", "reviewed"].includes(value) ? value : "newest";
  } catch {
    return "newest";
  }
}
export function saveReviewSort(value, storage) {
  try {
    (storage ?? window.localStorage).setItem(sortKey, value);
  } catch {
    /* Storage may be unavailable. */
  }
}
