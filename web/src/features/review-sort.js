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
