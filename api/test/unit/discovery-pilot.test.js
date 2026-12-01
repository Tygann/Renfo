import { expect, test, vi } from "vitest";
import { readSpaceCoastAnnouncement } from "../../scripts/discovery-pilot.mjs";
import { runDiscoveryCheck, runSavedDiscoveryCheck, spaceCoastSource } from "../../domain/monitor-discovery-runner.js";
import { normalizeSubmissionId } from "../../lib/festival-submissions.js";
import { readBayAreaAnnouncement, readCapeMayAnnouncement, readCentralCoastAnnouncement, readDiscoveryDirectory, readOrlandoAnnouncement, readPittsburghAnnouncement, readRenfestHighlights, readRenfestLeads, readRenlistLeads,
  readStructuredFestival, readTreasureCoastAnnouncement } from "../../lib/monitor-discovery-source.js";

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
    expect(await runDiscoveryCheck(callRenfo, [spaceCoastSource], async () => [])).toEqual({ outcome: "prior_proposal" });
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

test("directory results exclude existing festivals and never create unverified proposals", async () => {
  const card = (id, name, category) => `<a href="/event/${id}" class="event-card">
    <span class="event-tag">${category}</span><h3>${name}</h3>
    <p class="event-location">&#128205; Viera, FL</p></a>`;
  const entries = readDiscoveryDirectory(card(1, "Known Faire", "Renaissance Faire")
    + card(2, "New Faire", "Medieval Festival") + card(3, "Unrelated", "Other"));
  const callRenfo = vi.fn().mockResolvedValueOnce(Response.json([{ name: "Known Faire", city: "Viera", state: "FL" }]))
    .mockResolvedValueOnce(Response.json([]));
  expect(await runDiscoveryCheck(callRenfo, [], async () => entries)).toEqual({
    outcome: "leads_need_verification",
    leads: [{ name: "New Faire", city: "Viera", state: "FL", url: "https://www.renfairedirectory.com/event/2" }],
  });
  expect(callRenfo.mock.calls).toEqual([["/api/festivals"], ["/api/festival-creates?limit=100&offset=0"]]);
});

test("structured discovery requires explicit openings and preserves different closing hours", () => {
  const url = "https://organizer.example/";
  const identity = { name: "Example Medieval Festival", city: "Lakeside", state: "CA", website: url };
  const shared = {
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { address: { "@type": "PostalAddress", streetAddress: "15805 El Monte Road",
      addressLocality: "Lakeside", addressRegion: "CA", postalCode: "92040", addressCountry: "US" } },
  };
  const subEvent = [{ "@id": "#sat" }, { "@id": "#sun" }];
  const saturday = { ...shared, ...subEvent[0], "@type": "Event", superEvent: { "@id": "#festival" },
    startDate: "2026-12-05T10:00:00-08:00", endDate: "2026-12-05T20:00:00-08:00" };
  const sunday = { ...saturday, ...subEvent[1], startDate: "2026-12-06T10:00:00-08:00", endDate: "2026-12-06T18:00:00-08:00" };
  const festival = { ...shared, "@id": "#festival", "@type": "Festival", name: identity.name, url,
    subEvent, startDate: saturday.startDate, endDate: sunday.endDate };
  const read = (...events) => readStructuredFestival(
    `<script type="application/ld+json">${JSON.stringify({ "@graph": [festival, ...events] })}</script>`,
    url, identity, "America/Los_Angeles",
  );
  expect(read(saturday, sunday).scheduleProposal.dates.map(day => day.closingTime)).toEqual(["20:00:00", "18:00:00"]);
  expect(read(saturday)).toBeNull();
});

test("Orlando verification requires explicit public dates, hours and venue", () => {
  const page = "<h1>The Orlando Renaissance Festival</h1><p>Vendor applications are now closed for our 2026 season.</p>"
    + "<p>Dates &amp; Times Dec 5, 6, 12, 13, 19, &amp; 20 10:00AM to 5:30PM</p>"
    + "<p>Festival Location Southport Community Park 3505 E Landstreet, Orlando, FL, 32827</p>";
  expect(readOrlandoAnnouncement(page)?.scheduleProposal.dates).toHaveLength(6);
  expect(readOrlandoAnnouncement(page.replace("19, &amp; 20", "19"))).toBeNull();
  expect(readOrlandoAnnouncement(page.replace("Southport Community Park", "Other Park"))).toBeNull();
});

test("directory discovery can submit a verified lead using its organizer URL", async () => {
  const year = String(new Date().getUTCFullYear() + 1);
  const candidate = readSpaceCoastAnnouncement(announcement.replace("2027", year));
  const { name, city, state } = candidate.proposedFestival;
  const lead = { name, city, state, url: "https://www.renfairedirectory.com/event/1" };
  const read = vi.fn().mockResolvedValue(candidate);
  const callRenfo = vi.fn().mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json({ id: "verified" }));
  expect(await runDiscoveryCheck(callRenfo, [], async () => [lead], [{ name, city, state, read }]))
    .toEqual({ outcome: "submitted_for_review", proposalId: "verified" });
  expect(read).toHaveBeenCalledWith();
  expect(callRenfo.mock.calls[2][1].proposal.submissionNotes).toContain(candidate.sourceUrl);
});

test("Cape May requires the organizer's faire address and both public opening days", () => {
  const directory = '<a href="/fairs/cape-may-renaissance-faire"><h4>Cape May Renaissance Faire</h4> Cape May Court House, NJ</a>';
  const page = "<p>The Cape May Renaissance Faire is one weekend only, May 1-2, 2027. The Faire is rain or shine. "
    + "The Faire runs from 11am-6pm each day.</p>"
    + "<p>For GPS to the Faire and paid parking: 355 Court House South Dennis Road, Cape May Court House, NJ 08210</p>";
  expect(readRenlistLeads(directory)).toHaveLength(1);
  expect(readRenlistLeads(directory)[0]).toMatchObject({ city: "Cape May Court House", state: "NJ" });
  expect(readCapeMayAnnouncement(page)?.scheduleProposal.dates.map(day => day.startDate)).toEqual(["2027-05-01", "2027-05-02"]);
  expect(readCapeMayAnnouncement(page.replace("Faire and paid", "Zoo and free"))).toBeNull();
  expect(readCapeMayAnnouncement(page.replace("1-2", "1-3"))).toBeNull();
});

test("RenFest directory cards produce leads with only same-site URLs", () => {
  const card = '<a href="/festivals/example-fair" class="festival-item flex">'
    + '<span class="block leading-snug">Example Medieval Fair</span> '
    + '<span class="text-xs text-text-muted">Example, NJ</span></a>';
  expect(readRenfestLeads(card)).toEqual([{
    name: "Example Medieval Fair", city: "Example", state: "NJ",
    url: "https://www.renfest.org/festivals/example-fair",
  }]);
  expect(readRenfestLeads(card.replace("/festivals/example-fair", "https://elsewhere.example/festivals/example-fair"))).toEqual([]);
});

test("manual discovery falls back to current RenFest homepage highlights", async () => {
  const homepage = '<h3><a href="/festivals/example-fair">Example Renaissance Faire</a></h3>'
    + '<p>Example, NJ <span>Coming soon</span></p>';
  expect(readRenfestHighlights(homepage)).toHaveLength(1);
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async url => {
    if (url === "https://www.renfest.org/festivals") return new Response(null, { status: 403 });
    return new Response(url === "https://www.renfest.org/" ? homepage : "");
  });
  try {
    const result = await runDiscoveryCheck(async () => Response.json([]), []);
    expect(result.outcome).toBe("leads_need_verification");
    expect(result.directories.at(-1)).toEqual({ name: "RenFest.org", status: "checked_highlights" });
    expect(fetcher).toHaveBeenCalledWith("https://www.renfest.org/festivals", expect.objectContaining({
      headers: { "User-Agent": "Renfo Festival Directory" },
    }));
    expect(result.leads[0].url).toBe("https://www.renfest.org/festivals/example-fair");
  } finally {
    fetcher.mockRestore();
  }
});

test("saved RenFest leads stay visible without authorizing proposals when the site is unavailable", async () => {
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async url =>
    new Response(null, { status: url.startsWith("https://www.renfest.org/") ? 403 : 200 }));
  try {
    const callRenfo = vi.fn(async () => Response.json([]));
    const result = await runDiscoveryCheck(callRenfo, []);
    expect(result.outcome).toBe("leads_need_verification");
    expect(result.directories.at(-1)).toEqual({ name: "RenFest.org", status: "saved_leads" });
    expect(result.leads[0].name).toBe("Grand Lake Renaissance Festival");
    expect(callRenfo.mock.calls.every(args => args.length === 1)).toBe(true);
  } finally {
    fetcher.mockRestore();
  }
});

test("new organizer verifiers require the published venue and opening schedule", () => {
  const central = "The festival will take place on July 17 &amp; 18, 2027, at Laguna Lake Park in San Luis Obispo, California. "
    + "Hours are 10 AM &#8211; 6 PM. Laguna Lake Park is located at 504 Madonna Road in San Luis Obispo.";
  expect(readCentralCoastAnnouncement(central)?.scheduleProposal.dates).toHaveLength(2);
  expect(readCentralCoastAnnouncement(central.replace("504 Madonna Road", "another address"))).toBeNull();
  const faq = "We are open Saturdays and Sundays, February 20th – April 4th, 2027. Festival hours are rain or shine from 10am – 6pm.";
  const home = "MAIN ENTRANCE 12838 Auton Rd., Dade City, FL 33525";
  const result = readBayAreaAnnouncement(faq, home);
  expect(result?.scheduleProposal.dates).toHaveLength(14);
  expect(result?.scheduleProposal.dates.at(-1)?.startDate).toBe("2027-04-04");
  expect(readBayAreaAnnouncement(faq, home.replace("MAIN ENTRANCE", "MAIL TO"))).toBeNull();
});

test("manual discovery can propose a returning festival without inventing opening days", async () => {
  const year = new Date().getUTCFullYear() + 1;
  const page = `<h1>Pittsburgh Renaissance Festival</h1><p>We will see everyone in August of ${year} for our 20th anniversary.</p><p>112 Renaissance Lane West Newton, PA 15089</p>`;
  const read = async () => readPittsburghAnnouncement(page);
  const { name, city, state } = (await read()).proposedFestival;
  const callRenfo = vi.fn(async (_endpoint, write) => Response.json(write ? { id: "listing" } : []));
  const result = await runDiscoveryCheck(callRenfo, [], async () => [{ name, city, state }], [{ name, city, state, read }]);
  expect(result).toEqual({ outcome: "submitted_for_review", proposalId: "listing" });
  const { proposal } = callRenfo.mock.calls.at(-1)[1];
  expect(proposal).not.toHaveProperty("scheduleProposal");
  expect(proposal.proposedFestival).not.toHaveProperty("dateBegin");
  expect(proposal.submissionNotes).toContain("Exact opening days and hours are unverified");
  expect(readPittsburghAnnouncement(page.replace("112 Renaissance Lane", "different address"))).toBeNull();
});

test("discovery rechecks saved leads against the catalog and retains unresolved entries", async () => {
  const saved = [
    { name: "Former lead", city: "Austin", state: "TX", url: "https://www.therenlist.com/fairs/former-lead" },
    { name: "Dragon's Brook Renaissance Faire", city: "Mount Vernon", state: "MO", url: "https://www.renfest.org/festivals/dragons-brook-renaissance-faire" },
  ];
  const journal = { get: vi.fn().mockResolvedValue(saved), put: vi.fn().mockResolvedValue(undefined) };
  const html = '<a href="/festivals/dragons-brook-renaissance-faire" class="festival-item flex">'
    + '<span class="block leading-snug">Dragon&#39;s Brook Renaissance Faire</span> '
    + '<span class="text-xs text-text-muted">Mount Vernon, MO</span></a>';
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async url =>
    new Response(url === "https://www.renfest.org/festivals" ? html : ""));
  try {
    const callRenfo = vi.fn(async endpoint => Response.json(endpoint === "/api/festivals" ? [saved[0]] : []));
    const result = await runSavedDiscoveryCheck({ FESTIVAL_SNAPSHOT_KV: journal }, callRenfo);
    expect(result.leads).toEqual([saved[1]]);
    expect(JSON.parse(journal.put.mock.calls[0][1])).toEqual([saved[1]]);
    expect(callRenfo.mock.calls.every(args => args.length === 1)).toBe(true);
  } finally {
    fetcher.mockRestore();
  }
});
