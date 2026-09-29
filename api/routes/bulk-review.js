import { authService } from "../domain/auth.js";
import { approveBatch, validateApprovalBatch } from "../domain/bulk-review.js";
import { jsonResponse, readJsonBody } from "../lib/http.js";
import { handleScheduleRequest } from "./schedules.js";

export async function handleBulkApproval(request, env, corsHeaders, ctx, handlers) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  const reviewer = await authService.requireReviewer(request, env, corsHeaders);
  if (reviewer.errorResponse) return reviewer.errorResponse;
  const body = await readJsonBody(request);
  if (!validateApprovalBatch(body?.items)) return jsonResponse(400, { error: "invalid_approval_batch" }, corsHeaders);
  const results = await approveBatch(body.items, (item) => {
    const path = item.type === "schedule"
      ? `/api/v1/admin/schedule-submissions/${item.id}/approve`
      : `/api/admin/festival-${item.type === "edit" ? "edits" : "creates"}/${item.id}/approve`;
    const individual = new Request(new URL(path, request.url), {
      method: "POST", headers: request.headers,
      body: JSON.stringify({ reviewNotes: item.reviewNotes ?? "" }),
    });
    if (item.type === "schedule") return handleScheduleRequest(individual, env, corsHeaders, ctx);
    const handler = item.type === "edit" ? handlers.handleAdminFestivalEditReviewRequest : handlers.handleAdminFestivalCreateReviewRequest;
    return handler(individual, env, corsHeaders, ctx, item.id, "approve");
  });
  return jsonResponse(200, { results }, corsHeaders);
}
