import { expect, test, vi } from "vitest";
import { prepareDiscoveryProposal } from "../../scripts/monitor-discovery.js";

const proposedFestival = { name: "Café Faire", address: "100 Main St", city: "Austin", state: "TX", zip: "78701", website: "https://organizer.example/faire" };
const candidate = { proposedFestival, sourceUrl: "https://organizer.example/faire", organizerClaim: "The organizer lists the event and its Austin venue." };

test("discovery reuses create validation and includes the organizer claim in the proposal", async () => {
  const read = vi.fn().mockResolvedValue([]);
  const result = await prepareDiscoveryProposal(candidate, read);
  expect(result.proposedFestival).toEqual(proposedFestival);
  expect(result.submissionNotes).toContain(candidate.sourceUrl);
  expect(result.submissionNotes).toContain(candidate.organizerClaim);
  expect(read.mock.calls.map(([path]) => path)).toEqual(["/api/festivals", "/api/festival-creates?limit=100&offset=0"]);
});

test("catalog identity matches ignore case, accents, and punctuation", async () => {
  const read = vi.fn().mockResolvedValueOnce([{ ...proposedFestival, name: "CAFE-FAIRE" }]);
  await expect(prepareDiscoveryProposal(candidate, read)).rejects.toThrow("Possible existing festival");
  expect(read).toHaveBeenCalledTimes(1);
});

test("discovery checks later pages and considers rejected proposals", async () => {
  const read = vi.fn().mockResolvedValueOnce([])
    .mockResolvedValueOnce(Array.from({ length: 100 }, (_, id) => ({ id })))
    .mockResolvedValueOnce([{ status: "rejected", proposedChanges: proposedFestival }]);
  await expect(prepareDiscoveryProposal(candidate, read)).rejects.toThrow("Possible duplicate new-festival proposal");
  expect(read.mock.calls[2][0]).toContain("offset=100");
});
