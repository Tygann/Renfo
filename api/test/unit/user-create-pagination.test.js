import { expect, it, vi } from "vitest";
import { createSubmissionRouteHandlers } from "../../routes/submissions.js";
import { buildSupabaseFestivalCreateSubmissionsByUserUrl } from "../../lib/supabase.js";
it("validates user create offsets while keeping the authenticated owner", async () => {
  const fetchList = vi.fn().mockResolvedValue([]);
  const handlers = createSubmissionRouteHandlers({ authService: { getAuthenticatedSupabaseUser: async () => ({ id: "owner" }) }, submissionService: { fetchUserFestivalCreateSubmissions: fetchList } });
  const request = offset => new Request(`https://renfo.app/api/festival-creates?limit=100&offset=${offset}`, { headers: { Authorization: "Bearer token" } });
  expect((await handlers.handleUserFestivalCreatesListRequest(request(100), {}, {})).status).toBe(200);
  expect(fetchList).toHaveBeenCalledWith({}, "token", "owner", "", 100, 100);
  expect((await handlers.handleUserFestivalCreatesListRequest(request(-1), {}, {})).status).toBe(400);
});
it("uses stable ordering for user create pages", () => {
  const url = new URL(buildSupabaseFestivalCreateSubmissionsByUserUrl({ SUPABASE_URL: "https://example.supabase.co" }, "owner", "", 100, 100));
  expect(url.searchParams.get("offset")).toBe("100");
  expect(url.searchParams.get("order")).toBe("created_at.desc,id.desc");
});
