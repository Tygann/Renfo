import { afterEach, expect, it, vi } from "vitest";
import { createSubmissionRouteHandlers } from "../../routes/submissions.js";

const actor = "10000000-0000-4000-8000-000000000001";
const key = "10000000-0000-4000-8000-000000000003";
const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_API_KEY: "sb_publishable_test" };
const handlers = createSubmissionRouteHandlers({ authService: { getAuthenticatedSupabaseUser: async () => ({ id: actor }) } });
const festival = { name: "Fixture Faire", address: "100 Main St", city: "Austin", state: "TX", zip: "78701", website: "https://organizer.example" };
const notes = "Organizer announced the faire: https://organizer.example";
const row = { id: key, submitted_by: actor, proposed_festival: festival, submission_notes: notes };
const request = (proposedFestival = festival) => new Request("https://www.renfo.app/api/festival-creates", {
  method: "POST", headers: { Authorization: "Bearer fake", "Idempotency-Key": key },
  body: JSON.stringify({ proposedFestival, submissionNotes: notes }),
});

afterEach(() => vi.unstubAllGlobals());

it("recovers the original create when an identical request races the insert", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(Response.json([row]));
  vi.stubGlobal("fetch", fetch);
  const response = await handlers.handleFestivalCreateSubmissionRequest(request(), env, {});
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(row);
  expect(JSON.parse(fetch.mock.calls[1][1].body).id).toBe(key);
  expect(new URL(fetch.mock.calls[2][0]).searchParams.get("submitted_by")).toBe(`eq.${actor}`);
});

it("rejects reuse of a create request ID for different festival data", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json([row]));
  vi.stubGlobal("fetch", fetch);
  const response = await handlers.handleFestivalCreateSubmissionRequest(request({ ...festival, name: "Different Faire" }), env, {});
  expect(response.status).toBe(409);
  expect((await response.json()).error).toBe("idempotency_conflict");
  expect(fetch).toHaveBeenCalledTimes(1);
});
