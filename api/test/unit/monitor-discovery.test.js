import { expect, test, vi } from "vitest";
import { findDiscoveryMatch, prepareDiscoveryProposal } from "../../scripts/monitor-discovery.js";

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

test("discovery includes a normalized schedule without a preassigned festival ID", async () => {
  const dates = ["2027-04-24", "2027-04-25", "2027-05-01", "2027-05-02"];
  const scheduleProposal = {
    season: { label: "2027", year: 2027, startDate: dates[0], endDate: dates.at(-1), timezone: "America/Chicago",
      dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "complete" },
    dates: dates.map(date => ({ startDate: date, endDate: date, openingTime: "10:00", closingTime: "17:00",
      eventType: "general_admission", status: "scheduled", admissionType: "unknown" })),
    evidence: [{ url: candidate.sourceUrl, sourceType: "organizer", excerpt: "Four public openings across two weekends." }],
  };
  const result = await prepareDiscoveryProposal({ ...candidate, scheduleProposal }, vi.fn().mockResolvedValue([]));
  expect(result.scheduleProposal.dates.map(date => date.startDate)).toEqual(dates);
  expect(result.scheduleProposal).not.toHaveProperty("festivalId");
  await expect(prepareDiscoveryProposal({ ...candidate, scheduleProposal: { ...scheduleProposal, festivalId: 1 } },
    vi.fn())).rejects.toThrow();
});

test("discovery checks later pages and considers rejected proposals", async () => {
  const read = vi.fn().mockResolvedValueOnce([])
    .mockResolvedValueOnce(Array.from({ length: 100 }, (_, id) => ({ id })))
    .mockResolvedValueOnce([{ status: "rejected", proposedChanges: proposedFestival }]);
  await expect(prepareDiscoveryProposal(candidate, read)).rejects.toThrow("Possible duplicate new-festival proposal");
  expect(read.mock.calls[2][0]).toContain("offset=100");
});

test("the Camlann directory alias matches the pending organizer-named faire", async () => {
  const alias = { name: "Camlann Medieval Village: A Festival for May", city: "Carnation", state: "WA",
    address: "10320 Kelly Rd NE", zip: "98014" };
  const read = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([
    { status: "pending", proposedChanges: { ...alias, name: "Camlann May Faire" } },
  ]);
  await expect(findDiscoveryMatch(alias, read)).resolves.toBe("prior_proposal");
  const result = await prepareDiscoveryProposal({ ...candidate, proposedFestival: alias,
    sourceUrl: "https://www.camlann.org/visit/" }, async () => []);
  expect(result.proposedFestival.name).toBe("Camlann May Faire");
});

test("the conflicting Brevard directory card is filtered without merging Treasure Coast", async () => {
  const brevard = { name: "Brevard Renaissance Fair", city: "Melbourne", state: "FL", website: "https://brevardrenaissancefair.com/" };
  const lead = { name: brevard.name, city: "Vero Beach", state: "FL",
    url: "https://www.renfest.org/festivals/brevard-renaissance-fair" };
  const read = async endpoint => endpoint === "/api/festivals" ? [brevard] : [];
  await expect(findDiscoveryMatch(lead, read)).resolves.toBe("catalog_match");
  await expect(findDiscoveryMatch({ ...lead, name: "Treasure Coast Renaissance Festival" }, read)).resolves.toBeNull();
  await expect(findDiscoveryMatch({ ...lead, url: "https://organizer.example/" }, read)).resolves.toBeNull();
});
