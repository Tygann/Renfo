export interface SubmissionSummary {
  id: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

// TODO: Add typed clients for `/api/festival-edits` and `/api/festival-creates`.
// Keep payload validation and response mapping in this feature boundary.
export async function listUserSubmissions(): Promise<SubmissionSummary[]> {
  return [];
}
