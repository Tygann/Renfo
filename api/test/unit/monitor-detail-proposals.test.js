import { afterEach, expect, test, vi } from "vitest";
import { proposeMonitorDetails } from "../../domain/monitor-detail-proposals.js";
import { normalizeSubmissionId } from "../../lib/festival-submissions.js";

const source = { festivalId: 23, scope: "details", url: "https://www.clarkcountynv.gov/calendar/parks-and-recreation/100926-ren-fair" };
const page = '<a href="https://lvrenfair.com/">official Age of Chivalry Renaissance Festival website</a>';
const oldWebsite = "http://www.lvrenfair.com";

afterEach(() => vi.restoreAllMocks());

test("a county-confirmed canonical URL produces one field change with an accepted key", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(page));
  const call = vi.fn().mockResolvedValueOnce(Response.json([{ id: 23, website: oldWebsite }]))
    .mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json({ id: "proposal" }));
  expect(await proposeMonitorDetails(source, call)).toEqual({ outcome: "details_proposal_recorded", proposalId: "proposal" });
  const [endpoint, { key, proposal }] = call.mock.calls[2];
  expect(endpoint).toBe("/api/festival-edits");
  expect(normalizeSubmissionId(key)).toBe(key);
  expect(proposal.proposedChanges).toEqual({ website: "https://lvrenfair.com/" });
});

test("a pending website edit prevents another proposal", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(page));
  const call = vi.fn().mockResolvedValueOnce(Response.json([{ id: 23, website: oldWebsite }]))
    .mockResolvedValueOnce(Response.json([{ status: "pending", proposedChanges: { website: "https://other.example/" } }]));
  expect(await proposeMonitorDetails(source, call)).toEqual({ outcome: "details_need_review" });
  expect(call).toHaveBeenCalledTimes(2);
});
