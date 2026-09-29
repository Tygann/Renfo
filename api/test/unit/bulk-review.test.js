import { afterEach, expect, it, vi } from "vitest";
import { approveBatch, validateApprovalBatch } from "../../domain/bulk-review.js";
import { authService } from "../../domain/auth.js";
import { handleBulkApproval } from "../../routes/bulk-review.js";
import { createAdminRouteHandlers } from "../../routes/admin.js";
import { buildSupabaseFestivalEditSubmissionsListUrl, buildSupabaseFestivalCreateSubmissionsListUrl } from "../../lib/supabase.js";

const id = "20000000-0000-4000-8000-000000000001";
afterEach(() => vi.restoreAllMocks());

it("rejects oversized, duplicate and malformed batches before approving", () => {
  const item = { type: "edit", id };
  expect(validateApprovalBatch([item])).toBe(true);
  for (const items of [[], [item, item], Array(6).fill(item), [{ type: "unknown", id }], [{ type: "edit", id: "invalid" }], [{ type: "edit", id: null }]]) {
    expect(validateApprovalBatch(items)).toBe(false);
  }
});

it("continues after an individual conflict or exception", async () => {
  const approve = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ error: "submission_not_pending" }), { status: 409 }))
    .mockRejectedValueOnce(new Error("Unavailable"))
    .mockResolvedValueOnce(new Response(JSON.stringify({ decision: "approved" })));
  const results = await approveBatch([{ type: "edit", id }, { type: "schedule", id }, { type: "create", id }], approve);
  expect(results.map((result) => result.approved)).toEqual([false, false, true]);
  expect(results[0].message).toBe("submission_not_pending");
});

it("requires reviewer authorization before reading or processing the batch", async () => {
  vi.spyOn(authService, "requireReviewer").mockResolvedValue({ errorResponse: new Response(null, { status: 403 }) });
  const handler = vi.fn();
  const response = await handleBulkApproval(new Request("https://renfo.app/api/admin/submissions/approve-batch", { method: "POST", body: JSON.stringify({ items: [{ type: "edit", id }] }) }), {}, {}, {}, { handleAdminFestivalEditReviewRequest: handler });
  expect(response.status).toBe(403);
  expect(handler).not.toHaveBeenCalled();
});

it("reuses individual approval and forwards reviewer notes", async () => {
  vi.spyOn(authService, "requireReviewer").mockResolvedValue({ user: { id } });
  const handler = vi.fn(async (request) => {
    expect(await request.json()).toEqual({ reviewNotes: "Verified organizer dates" });
    expect(request.headers.get("Authorization")).toBe("Bearer token");
    return new Response(JSON.stringify({ decision: "approved" }));
  });
  const response = await handleBulkApproval(new Request("https://renfo.app/api/admin/submissions/approve-batch", { method: "POST", headers: { Authorization: "Bearer token" }, body: JSON.stringify({ items: [{ type: "edit", id, reviewNotes: "Verified organizer dates" }] }) }), {}, {}, {}, { handleAdminFestivalEditReviewRequest: handler });
  expect((await response.json()).results[0].approved).toBe(true);
  expect(handler.mock.calls[0].slice(4)).toEqual([id, "approve"]);
});

it("passes validated offsets through both admin list routes", async () => {
  const fetchList = vi.fn().mockResolvedValue([]);
  const handlers = createAdminRouteHandlers({ authService: { requireReviewer: async () => ({ user: { id } }) }, submissionService: { fetchAdminFestivalEditSubmissions: fetchList, fetchAdminFestivalCreateSubmissions: fetchList } });
  for (const handler of [handlers.handleAdminFestivalEditsListRequest, handlers.handleAdminFestivalCreatesListRequest]) {
    expect((await handler(new Request("https://renfo.app/api/admin/festival-edits?limit=100&offset=200&status=all"), {}, {})).status).toBe(200);
    expect(fetchList).toHaveBeenLastCalledWith({}, "", 100, 200);
    expect((await handler(new Request("https://renfo.app/api/admin/festival-edits?offset=-1"), {}, {})).status).toBe(400);
  }
});

it("uses stable ordering and offsets in Supabase review queries", () => {
  for (const build of [buildSupabaseFestivalEditSubmissionsListUrl, buildSupabaseFestivalCreateSubmissionsListUrl]) {
    const url = new URL(build({ SUPABASE_URL: "https://example.supabase.co" }, "pending", 100, 200));
    expect(url.searchParams.get("offset")).toBe("200");
    expect(url.searchParams.get("order")).toBe("created_at.desc,id.desc");
  }
});
