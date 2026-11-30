import { expect, test, vi } from "vitest";
import { readSpaceCoastAnnouncement } from "../../scripts/discovery-pilot.mjs";
import { runDiscoveryCheck, spaceCoastSource } from "../../domain/monitor-discovery-runner.js";
import { normalizeSubmissionId } from "../../lib/festival-submissions.js";
import { readTreasureCoastAnnouncement } from "../../lib/monitor-discovery-source.js";

const announcement = `<h1>Space Coast Renaissance Fair Vendor Application</h1>
<p>Event Location: Space Coast Daily Park, 5775 Stadium Parkway, Viera, FL 32940</p>
<p>Event Dates &amp; Times:<br>January 9-10 and January 16-17, 2027<br>10:00 AM – 6:00 PM</p>`;

test("the discovery pilot records each advertised opening and its hours", () => {
  const candidate = readSpaceCoastAnnouncement(announcement);
  expect(candidate.scheduleProposal.dates.map(day => day.startDate)).toEqual(["2027-01-09", "2027-01-10", "2027-01-16", "2027-01-17"]);
  expect(candidate.scheduleProposal.dates.at(-1)).toMatchObject({ openingTime: "10:00:00", closingTime: "18:00:00" });
});

test("unexpected venue or longer date blocks require review", () => {
  expect(readSpaceCoastAnnouncement(announcement.replace("5775", "5776"))).toBeNull();
  expect(readSpaceCoastAnnouncement(announcement.replace("9-10", "9-12"))).toBeNull();
});

test("discovery can continue past an unavailable organizer and requires all announced weekends", async () => {
  const page = `2027 Treasure Coast Renaissance Festival January 9 - February 14, 2027 Fair Hours
    Saturday &amp; Sunday 10:00 AM to 6:00 PM Event Address 750 154th Ave Vero Beach, FL 32966
    2027 Themed Weekend Schedule January 9 – 10 | January 16 – 17 | January 23 – 24 |
    January 30 – 31 | February 6 – 7 | February 13 – 14 | Welcome to DragonBridge Farms`;
  const candidate = readTreasureCoastAnnouncement(page);
  expect(candidate.scheduleProposal.dates).toHaveLength(12);
  expect(readTreasureCoastAnnouncement(page.replace("February 13 – 14", "February 12 – 14"))).toBeNull();
  // Use a rolling fixture so the routing test remains useful once the 2027 event ends.
  const year = new Date().getUTCFullYear() + 1;
  const upcoming = readSpaceCoastAnnouncement(announcement.replace("2027", String(year)));
  const callRenfo = vi.fn().mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json({ id: "candidate" }));
  expect(await runDiscoveryCheck(callRenfo, [
    { identity: candidate.proposedFestival, read: vi.fn().mockRejectedValue(new Error("offline")) },
    { identity: upcoming.proposedFestival, url: upcoming.sourceUrl, read: async () => upcoming },
  ])).toEqual({ outcome: "submitted_for_review", proposalId: "candidate" });
});

test("manual discovery reuses an existing proposal and submits a new candidate once", async () => {
  const html = announcement.replace("2027", String(new Date().getUTCFullYear() + 1));
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(html));
  try {
    const candidate = readSpaceCoastAnnouncement(html);
    const callRenfo = vi.fn().mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json([
      { proposedChanges: candidate.proposedFestival, status: "pending" },
    ]));
    expect(await runDiscoveryCheck(callRenfo, [spaceCoastSource])).toEqual({ outcome: "prior_proposal" });
    expect(callRenfo).toHaveBeenCalledTimes(2);
    expect(fetcher).not.toHaveBeenCalled();
    callRenfo.mockReset().mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json({ id: "proposal" }, { status: 201 }));
    expect(await runDiscoveryCheck(callRenfo, [spaceCoastSource])).toEqual({ outcome: "submitted_for_review", proposalId: "proposal" });
    expect(callRenfo.mock.calls[2][1].proposal.scheduleProposal.dates).toHaveLength(4);
    const { key } = callRenfo.mock.calls[2][1];
    expect(normalizeSubmissionId(key)).toBe(key);
    expect(key[14]).toBe("5");
  } finally {
    fetcher.mockRestore();
  }
});
