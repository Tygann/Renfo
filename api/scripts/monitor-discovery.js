const CREATE_ENDPOINT = "/api/festival-creates";

function normalizeIdentity(value) {
  return String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function sourceIdentity(value) {
  try {
    const url = new URL(value);
    return `${url.hostname.replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return "";
  }
}

function verifiedEventName(festival) {
  const name = normalizeIdentity(festival.name);
  const city = normalizeIdentity(festival.city);
  const state = normalizeIdentity(festival.state);
  if (city === "carnation" && state === "wa" &&
      ["camlann may faire", "camlann medieval village a festival for may"].includes(name))
    return "Camlann May Faire";
  return null;
}

function sameCandidate(candidate, festival) {
  const nameMatches = normalizeIdentity(candidate.name) === normalizeIdentity(festival.name);
  const cityMatches = normalizeIdentity(candidate.city) === normalizeIdentity(festival.city);
  const stateMatches = normalizeIdentity(candidate.state) === normalizeIdentity(festival.state);
  const candidateWebsite = sourceIdentity(candidate.website);
  const verifiedName = verifiedEventName(candidate);
  if (verifiedName && verifiedName === verifiedEventName(festival)) return true;
  // RenFest combines the existing Brevard name with Vero Beach dates and
  // location. Filter that directory record against the known Brevard listing
  // without treating Brevard and Treasure Coast as the same catalog event.
  if (nameMatches && stateMatches && normalizeIdentity(candidate.name) === "brevard renaissance fair" &&
      normalizeIdentity(candidate.city) === "vero beach" && normalizeIdentity(festival.city) === "melbourne" &&
      /^renfest\.org\/festivals\/brevard-renaissance-(fair|festival)$/.test(sourceIdentity(candidate.url)) &&
      sourceIdentity(festival.website) === "brevardrenaissancefair.com") return true;
  return (nameMatches && cityMatches && stateMatches) ||
    (nameMatches && candidateWebsite && candidateWebsite === sourceIdentity(festival.website));
}

async function findDiscoveryMatch(proposedFestival, readEndpoint) {
  const catalog = await readEndpoint("/api/festivals");
  if (!Array.isArray(catalog)) throw new Error("Invalid festival catalog response.");
  if (catalog.some(festival => sameCandidate(proposedFestival, festival))) return "catalog_match";
  const seen = new Set();
  for (let offset = 0; ; offset += 100) {
    const proposals = await readEndpoint(`${CREATE_ENDPOINT}?limit=100&offset=${offset}`);
    if (!Array.isArray(proposals)) throw new Error("Invalid new-festival history response.");
    if (proposals.some(proposal => proposal.proposedChanges && sameCandidate(proposedFestival, proposal.proposedChanges)))
      return "prior_proposal";
    if (proposals.length < 100) return null;
    const before = seen.size;
    for (const proposal of proposals) seen.add(proposal.id);
    if (seen.size === before) throw new Error("New-festival history pagination stopped making progress.");
  }
}

async function prepareDiscoveryProposal(body, readEndpoint) {
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => !["proposedFestival", "scheduleProposal", "sourceUrl", "organizerClaim"].includes(key)))
    throw new Error("Discovery requires a festival, organizer source URL, and organizer claim.");
  const { sanitizeProposedFestivalForCreate } = await import("../lib/festival-submissions.js");
  const { value: proposedFestival, error } = sanitizeProposedFestivalForCreate(body.proposedFestival);
  if (error) throw new Error(error);
  let scheduleProposal;
  if (body.scheduleProposal != null) {
    if (["dateBegin", "dateEnd", "timeBegin", "timeEnd"].some(field => Object.hasOwn(proposedFestival, field)))
      throw new Error("Use only the structured schedule for dates and hours.");
    const { normalizeNewFestivalSchedule } = await import("../lib/festival-schedules.js");
    scheduleProposal = normalizeNewFestivalSchedule(body.scheduleProposal);
  }
  let source;
  try { source = new URL(body.sourceUrl); } catch { throw new Error("A direct organizer source URL is required."); }
  if (source.protocol !== "https:" || source.username || source.password || source.hash)
    throw new Error("A direct organizer HTTPS source URL is required.");
  if (sourceIdentity(source.href) === "camlann.org/visit") {
    proposedFestival.name = verifiedEventName(proposedFestival) ?? proposedFestival.name;
  }
  if (typeof body.organizerClaim !== "string" || !body.organizerClaim.trim())
    throw new Error("Record what the organizer confirms about this festival.");
  const submissionNotes = `Organizer evidence: ${source.href}\n${body.organizerClaim.trim()}`;
  if (submissionNotes.length > 2000) throw new Error("Discovery notes exceed the submission limit.");

  const match = await findDiscoveryMatch(proposedFestival, readEndpoint);
  if (match === "catalog_match")
    throw Object.assign(new Error("Possible existing festival. Review the catalog match before submitting."), { code: "catalog_match" });
  if (match === "prior_proposal")
    throw Object.assign(new Error("Possible duplicate new-festival proposal. Review prior submissions before submitting."), { code: "prior_proposal" });
  return { proposedFestival, submissionNotes, ...(scheduleProposal ? { scheduleProposal } : {}) };
}

module.exports = { CREATE_ENDPOINT, findDiscoveryMatch, prepareDiscoveryProposal, verifiedEventName };
