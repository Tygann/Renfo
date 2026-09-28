import { afterEach, expect, it, vi } from "vitest";
import { createSubmissionRouteHandlers } from "../../routes/submissions.js";

const actor = "10000000-0000-4000-8000-000000000001";
const key = "10000000-0000-4000-8000-000000000003";
const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_API_KEY: "sb_publishable_test" };
const handlers = createSubmissionRouteHandlers({ authService: { getAuthenticatedSupabaseUser: async () => ({ id: actor }) } });
const body = { festivalId: 1, proposedChanges: { website: "https://organizer.example" }, submissionNotes: "Official organizer: https://organizer.example" };
const row = { id: key, festival_id: 1, submitted_by: actor, proposed_changes: body.proposedChanges, submission_notes: body.submissionNotes, status: "pending" };
const request = (payload = body) => new Request("https://www.renfo.app/api/festival-edits", { method: "POST", headers: { Authorization: "Bearer fake", "Idempotency-Key": key }, body: JSON.stringify(payload) });
afterEach(() => vi.unstubAllGlobals());

it("replays a submitted edit with the same key and body", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify([row]), { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  const response = await handlers.handleFestivalEditSubmissionRequest(request(), env, {});
  expect(response.status).toBe(200);
  expect((await response.json()).id).toBe(key);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("rejects a changed body under a used key", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify([row]), { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  const response = await handlers.handleFestivalEditSubmissionRequest(request({ ...body, proposedChanges: { website: "https://other.example" } }), env, {});
  expect(response.status).toBe(409);
  expect((await response.json()).error).toBe("idempotency_conflict");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("uses the durable key as the new edit ID", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response("[]", { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify([row]), { status: 201 }));
  vi.stubGlobal("fetch", fetch);
  const response = await handlers.handleFestivalEditSubmissionRequest(request(), env, {});
  expect(response.status).toBe(201);
  expect(JSON.parse(fetch.mock.calls[1][1].body).id).toBe(key);
});
