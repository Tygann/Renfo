export interface ReviewQueueSummary {
  id: string;
  submissionType: "edit" | "create";
  status: "pending" | "approved" | "rejected";
}

// TODO: Add typed admin/reviewer clients for `/api/admin/*` routes here.
// This keeps moderation fetch logic out of route components and shared UI.
export async function listReviewQueue(): Promise<ReviewQueueSummary[]> {
  return [];
}
