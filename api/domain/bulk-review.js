import { normalizeSubmissionId } from "../lib/festival-submissions.js";

export function validateApprovalBatch(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 5) return false;
  const keys = new Set();
  for (const item of items) {
    if (!item || !["edit", "create", "schedule"].includes(item.type) ||
        typeof item.id !== "string" || normalizeSubmissionId(item.id) !== item.id ||
        (item.reviewNotes != null && (typeof item.reviewNotes !== "string" || item.reviewNotes.length > 2000))) return false;
    const key = `${item.type}:${item.id}`;
    if (keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}

// Reuse the individual review workflows so assets, transactions, authorization,
// revision history, and cache invalidation behave exactly as individual approval.
export async function approveBatch(items, approve) {
  const results = [];
  for (const item of items) {
    try {
      const response = await approve(item);
      const body = await response.json();
      results.push({ type: item.type, id: item.id, approved: response.ok,
        message: response.ok ? null : String(body?.message ?? body?.error ?? "Approval failed.") });
    } catch (error) {
      results.push({ type: item.type, id: item.id, approved: false,
        message: String(error?.message ?? "Approval failed.") });
    }
  }
  return results;
}
