export const BOT_USER_ID = "d1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d";

export function reviewKey(submission) {
  return `${submission.submissionType}:${submission.id}`;
}

export function findOverlappingReviews(submissions) {
  const counts = new Map();
  for (const item of submissions) {
    const festivalId = item.festivalId ?? item.festival_id;
    if (festivalId == null || item.submissionType === "create") continue;
    const key = String(festivalId);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return submissions.filter(
    (item) =>
      item.submissionType !== "create" &&
      (counts.get(String(item.festivalId ?? item.festival_id)) ?? 0) > 1,
  );
}
