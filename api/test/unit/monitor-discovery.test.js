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
