import discovery from "../scripts/monitor-discovery.js";
import { readBounded, readSpaceCoastAnnouncement, sourceUrl } from "../lib/monitor-discovery-source.js";

export async function runDiscoveryCheck(callRenfo) {
  const candidate = readSpaceCoastAnnouncement(await readBounded(sourceUrl));
  if (!candidate) return { outcome: "source_needs_review" };
  if (candidate.scheduleProposal.season.endDate < new Date().toISOString().slice(0, 10))
    return { outcome: "no_upcoming_event" };
  const read = async endpoint => {
    const response = await callRenfo(endpoint);
    if (!response.ok || response.headers.get("X-Renfo-Data-State") === "stale")
      throw new Error("Renfo discovery data unavailable.");
    return response.json();
  };
  let proposal;
  try {
    proposal = await discovery.prepareDiscoveryProposal({ ...candidate,
      organizerClaim: "The organizer publishes the venue, four public opening days, and opening hours." }, read);
  } catch (error) {
    if (["catalog_match", "prior_proposal"].includes(error.code)) return { outcome: error.code };
    throw error;
  }
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sourceUrl)));
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes.slice(0, 16), byte => byte.toString(16).padStart(2, "0")).join("");
  const key = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const response = await callRenfo(discovery.CREATE_ENDPOINT, { proposal, key });
  if (!response.ok) throw new Error("Renfo could not confirm the discovery proposal.");
  const result = await response.json();
  return { outcome: "submitted_for_review", proposalId: result.id };
}
