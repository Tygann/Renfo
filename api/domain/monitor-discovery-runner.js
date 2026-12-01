import discovery from "../scripts/monitor-discovery.js";
import { bayAreaIdentity, bayAreaUrl, canterburyIdentity, canterburyUrl, capeMayIdentity, capeMayUrl, centralCoastIdentity, centralCoastUrl,
  discoveryDirectoryUrl, orlandoUrl, pittsburghIdentity, pittsburghUrl,
  readBayAreaAnnouncement, readBounded, readCanterburyAnnouncement, readCapeMayAnnouncement, readCentralCoastAnnouncement, readPittsburghAnnouncement,
  readDiscoveryDirectory, readOrlandoAnnouncement, readRenfestHighlights, readRenfestLeads, readRenlistLeads,
  readSpaceCoastAnnouncement, renfestUrl, renlistUrl,
  readStructuredFestival, readTreasureCoastAnnouncement, sourceUrl, treasureCoastUrl } from "../lib/monitor-discovery-source.js";
import { inspectMonitorSource } from "./monitor-source-runner.js";

const santeeEvidence = "https://storage.googleapis.com/wzukusers/user-19925554/documents/cf2a33f67993414eaed9ce8f97f30fed/Santee%202027%20Entertainer%20Application-Print.pdf";
const urlNamespace = new Uint8Array([0x6b, 0xa7, 0xb8, 0x11, 0x9d, 0xad, 0x11, 0xd1, 0x80, 0xb4, 0x00, 0xc0, 0x4f, 0xd4, 0x30, 0xc8]);
export const spaceCoastSource = {
  url: sourceUrl,
  identity: { name: "Space Coast Renaissance Fair", city: "Viera", state: "FL", website: new URL("/", sourceUrl).href },
  read: async () => readSpaceCoastAnnouncement(await readBounded(sourceUrl)),
};

const santeeSource = {
  url: santeeEvidence,
  identity: { name: "Santee Renaissance Faire", city: "Santee", state: "CA", website: "https://oldetymeproductions.com/" },
  async read() {
    const source = await inspectMonitorSource({ url: santeeEvidence, scope: "assets" }, null);
    if (!source.snapshot) throw new Error("Organizer document unavailable.");
    // The approved evidence is for this exact revision of the organizer's PDF.
    if (source.snapshot.hash !== "ac7eaeee35b1befad4cfe163e659a48ac9b73d35cae3d199952ae534d340a191") return null;
    const days = ["2027-02-27", "2027-02-28", "2027-03-06", "2027-03-07"];
    return { proposedFestival: { ...this.identity, address: "9200 Magnolia Avenue", zip: "92071" },
      sourceUrl: santeeEvidence,
      scheduleProposal: { season: { label: "2027", year: 2027, startDate: days[0], endDate: days.at(-1),
        timezone: "America/Los_Angeles", dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "complete" },
      dates: days.map((day, index) => ({ startDate: day, endDate: day, openingTime: "10:00", closingTime: index ? "17:00" : "18:00",
        eventType: "general_admission", status: "scheduled", admissionType: "unknown" })),
      evidence: [{ url: santeeEvidence, sourceType: "organizer",
        excerpt: "The organizer lists four openings Feb 27–28 and Mar 6–7, 2027. Gates open at 10 a.m. each day and close at 6 p.m. Feb 27 and at 5 p.m. on the other three days." }] } };
  },
};

const treasureCoastSource = { url: treasureCoastUrl,
  identity: { name: "Treasure Coast Renaissance Festival", city: "Vero Beach", state: "FL", website: treasureCoastUrl },
  read: async () => readTreasureCoastAnnouncement(await readBounded(treasureCoastUrl)) };

const yuletideSource = {
  url: "https://yuletidemedievalfestival.com/",
  identity: { name: "Yuletide Medieval Festival", city: "Lakeside", state: "CA", website: "https://yuletidemedievalfestival.com/" },
  async read() {
    return readStructuredFestival(await readBounded(this.url), this.url, this.identity, "America/Los_Angeles");
  },
};

// A directory card can select a trusted adapter, but cannot choose a fetch URL.
const directoryVerifiers = [{
  name: "Orlando Renaissance Festival", city: "Orlando", state: "FL",
  read: () => readBounded(orlandoUrl).then(readOrlandoAnnouncement),
}, {
  ...capeMayIdentity, read: () => readBounded(capeMayUrl).then(readCapeMayAnnouncement),
}, {
  ...canterburyIdentity, read: () => readBounded(canterburyUrl).then(readCanterburyAnnouncement),
}, {
  ...centralCoastIdentity, read: () => readBounded(centralCoastUrl).then(readCentralCoastAnnouncement),
}, {
  ...bayAreaIdentity,
  async read() {
    const [faq, home] = await Promise.all([readBounded(bayAreaUrl), readBounded(new URL("/", bayAreaUrl).href)]);
    return readBayAreaAnnouncement(faq, home);
  },
}, {
  ...pittsburghIdentity, read: () => readBounded(pittsburghUrl).then(readPittsburghAnnouncement),
}];

// Public directory leads reviewed on 2026-11-30. Store only identity and
// provenance so these entries cannot serve as schedule or venue evidence.
const renfestLeadSnapshot = [
  ["Grand Lake Renaissance Festival", "Vinita", "OK", "grand-lake-renaissance-festival"],
  ["Canterbury Village Medieval Faire", "Lake Orion", "MI", "canterbury-village-medieval-faire"],
  ["Colorado Medieval Festival", "Loveland", "CO", "colorado-medieval-festival"],
  ["Lavonia Renaissance Festival", "Lavonia", "GA", "lavonia-renaissance-festival"],
].map(([name, city, state, slug]) => ({ name, city, state, url: `${renfestUrl}/${slug}` }));

async function readDirectoryLeads() {
  const names = ["Ren Faire Directory", "The Renlist", "RenFest.org"];
  // CloudFront serves its 404 page to Cloudflare's default Worker user agent.
  const renfestHeaders = { "User-Agent": "Renfo Festival Directory" };
  const results = await Promise.allSettled([
    readBounded(discoveryDirectoryUrl).then(readDiscoveryDirectory),
    readBounded(renlistUrl).then(readRenlistLeads).then(entries => entries.filter(entry => /renaissance|medieval/i.test(entry.name))),
    readBounded(renfestUrl, fetch, renfestHeaders).then(readRenfestLeads).then(entries => entries.filter(entry => /renaissance|medieval/i.test(entry.name))),
  ]);
  let renfestFallback;
  if (results[2].status === "rejected" || !results[2].value.length) {
    const [index, highlights] = await Promise.allSettled([
      readBounded(`${renfestUrl}/index.html`, fetch, renfestHeaders).then(readRenfestLeads),
      readBounded(new URL("/", renfestUrl).href, fetch, renfestHeaders).then(readRenfestHighlights),
    ]);
    for (const result of [index, highlights]) {
      const entries = result.status === "fulfilled" ? result.value.filter(entry => /renaissance|medieval/i.test(entry.name)) : [];
      if (!entries.length) continue;
      results[2] = { status: "fulfilled", value: entries };
      renfestFallback = result === index ? "checked" : "checked_highlights";
      break;
    }
    if (!renfestFallback) {
      results[2] = { status: "fulfilled", value: renfestLeadSnapshot };
      renfestFallback = "saved_leads";
    }
  }
  const available = results.filter(result => result.status === "fulfilled");
  const directories = results.map((result, index) => ({
    name: names[index],
    status: index === 2 && renfestFallback ? renfestFallback :
      result.status === "rejected" ? "unavailable" : result.value.length ? "checked" : "no_entries",
  }));
  const entries = new Map();
  // Interleave sources so the first directory cannot fill the visible list.
  const lists = available.map(result => result.value);
  for (let index = 0; index < Math.max(...lists.map(list => list.length)); index++) {
    for (const list of lists) {
      const entry = list[index];
      if (!entry) continue;
      const name = discovery.verifiedEventName(entry) ?? entry.name;
      const key = `${name}|${entry.city}|${entry.state}`.toLowerCase();
      if (!entries.has(key)) entries.set(key, { ...entry, name });
    }
  }
  return { entries: [...entries.values()], directories };
}

export async function runSavedDiscoveryCheck(env, callRenfo) {
  const journal = env.FESTIVAL_SNAPSHOT_KV;
  const key = "monitor:unresolved-discovery-leads:v1";
  if (!journal) return runDiscoveryCheck(callRenfo);
  let searched = false;
  const result = await runDiscoveryCheck(callRenfo, undefined, async () => {
    const [live, saved] = await Promise.all([
      readDirectoryLeads(),
      journal.get(key, "json").catch(() => null),
    ]);
    searched = true;
    const entries = new Map(live.entries.map(entry => [entry.url, entry]));
    for (const entry of Array.isArray(saved) ? saved : []) {
      if (!entries.has(entry.url)) entries.set(entry.url, entry);
    }
    return { ...live, entries: [...entries.values()] };
  });
  if (searched) {
    try {
      await journal.put(key, JSON.stringify(result.leads ?? []), { expirationTtl: 45 * 86400 });
    } catch (error) {
      console.warn("Renfo could not save unresolved discovery leads", { message: error.message });
    }
  }
  return result;
}

export async function runDiscoveryCheck(callRenfo, sources = [spaceCoastSource, santeeSource, treasureCoastSource, yuletideSource],
  readLeads = readDirectoryLeads,
  verifiers = directoryVerifiers) {
  const load = async endpoint => {
    const response = await callRenfo(endpoint);
    if (!response.ok || response.headers.get("X-Renfo-Data-State") === "stale")
      throw new Error("Renfo discovery data unavailable.");
    return response.json();
  };
  const reads = new Map();
  const read = endpoint => {
    if (!reads.has(endpoint)) reads.set(endpoint, load(endpoint));
    return reads.get(endpoint);
  };
  let candidate;
  let outcome;
  let directories;
  const leads = [];
  const today = new Date().toISOString().slice(0, 10);
  for (const entry of sources) {
    const match = await discovery.findDiscoveryMatch(entry.identity, read);
    if (match) {
      outcome ??= match;
      continue;
    }
    try {
      candidate = await entry.read();
    } catch {
      outcome = "organizer_unavailable";
      continue;
    }
    if (!candidate) {
      outcome = "source_needs_review";
      continue;
    }
    if ((candidate.scheduleProposal?.season.endDate ?? candidate.activeThrough ?? "") < today) {
      outcome = "no_upcoming_event";
      candidate = null;
      continue;
    }
    break;
  }
  if (!candidate) {
    let entries;
    try {
      const result = await readLeads();
      entries = Array.isArray(result) ? result : result.entries;
      directories = result.directories;
    } catch {
      return { outcome, directoryUnavailable: true };
    }
    const checks = entries.map(entry => ({ entry, verifier: verifiers.find(item =>
      item.name === entry.name && item.city === entry.city && item.state === entry.state) }));
    checks.sort((a, b) => Number(Boolean(b.verifier)) - Number(Boolean(a.verifier)));
    for (const { entry, verifier } of checks) {
      if (leads.length === 10 && !verifier) break;
      if (await discovery.findDiscoveryMatch(entry, read)) continue;
      if (verifier && !candidate) {
        try {
          const verified = await verifier.read();
          if ((verified?.scheduleProposal?.season.endDate ?? verified?.activeThrough ?? "") >= today) {
            candidate = verified;
            continue;
          }
        } catch {
          // Keep the directory lead visible when the organizer is unavailable.
        }
      }
      if (leads.length < 10) leads.push(entry);
    }
    if (!candidate) return {
      ...(leads.length ? { outcome: "leads_need_verification", leads } : { outcome }),
      ...(directories ? { directories } : {}),
    };
  }
  let proposal;
  try {
    proposal = await discovery.prepareDiscoveryProposal({
      proposedFestival: candidate.proposedFestival, sourceUrl: candidate.sourceUrl, scheduleProposal: candidate.scheduleProposal,
      organizerClaim: candidate.organizerClaim ?? "The organizer publishes the venue, four public opening days, and opening hours." }, read);
  } catch (error) {
    if (["catalog_match", "prior_proposal"].includes(error.code)) return { outcome: error.code };
    throw error;
  }
  const name = new TextEncoder().encode(candidate.sourceUrl);
  const input = new Uint8Array(urlNamespace.length + name.length);
  input.set(urlNamespace);
  input.set(name, urlNamespace.length);
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-1", input));
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes.slice(0, 16), byte => byte.toString(16).padStart(2, "0")).join("");
  const key = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const response = await callRenfo(discovery.CREATE_ENDPOINT, { proposal, key });
  if (!response.ok) throw new Error("Renfo could not confirm the discovery proposal.");
  const result = await response.json();
  return { outcome: "submitted_for_review", proposalId: result.id,
    ...(leads.length ? { leads } : {}), ...(directories ? { directories } : {}) };
}
