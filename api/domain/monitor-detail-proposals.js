import { readBounded } from "../lib/monitor-discovery-source.js";

const countySource = "https://www.clarkcountynv.gov/calendar/parks-and-recreation/100926-ren-fair";
const officialWebsite = "https://lvrenfair.com/";

export async function proposeMonitorDetails(source, callRenfo) {
  if (!callRenfo || source.festivalId !== 23 || source.scope !== "details" || source.url !== countySource) return null;
  const page = await readBounded(source.url);
  if (!/<a href="https:\/\/lvrenfair\.com\/">official Age of Chivalry Renaissance Festival website<\/a>/i.test(page))
    return { outcome: "details_need_review" };

  const catalogResponse = await callRenfo("/api/festivals");
  if (!catalogResponse.ok || catalogResponse.headers.get("X-Renfo-Data-State") === "stale")
    throw new Error("Current Renfo listing unavailable.");
  const festival = (await catalogResponse.json()).find(entry => entry.id === source.festivalId);
  const website = festival?.website?.trim().replace(/\/$/, "");
  if (website === officialWebsite.slice(0, -1)) return { outcome: "details_match_catalog" };
  // Only normalize the known old address. A domain change needs independent verification.
  if (website !== "http://www.lvrenfair.com") return { outcome: "details_need_review" };

  const history = await callRenfo(`/api/festival-edits?festivalId=${source.festivalId}&limit=100`);
  if (!history.ok) throw new Error("Renfo edit history unavailable.");
  const edits = await history.json();
  if (edits.length >= 100 || edits.some(edit => edit.proposedChanges?.website &&
      (edit.status === "pending" || (edit.status === "rejected" && edit.proposedChanges.website === officialWebsite))))
    return { outcome: "details_need_review" };
  // Fixed key for the one supported canonical URL correction.
  const key = "55702bf9-08c8-5dc2-925c-44a75e4861c9";
  const response = await callRenfo("/api/festival-edits", { key, proposal: { festivalId: source.festivalId,
    proposedChanges: { website: officialWebsite }, submissionNotes: `Clark County links to ${officialWebsite} as the official Age of Chivalry Renaissance Festival website. ${source.url}` } });
  if (!response.ok) throw new Error(`Festival detail proposal request failed (${response.status}).`);
  return { outcome: "details_proposal_recorded", proposalId: (await response.json()).id };
}
