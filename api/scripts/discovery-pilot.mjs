import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { readBounded, readSpaceCoastAnnouncement, sourceUrl } from "../lib/monitor-discovery-source.js";
export { readSpaceCoastAnnouncement };

const catalogUrl = "https://www.renfo.app/api/festivals";

function identity(value) {
  return String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function submitCandidate(candidate) {
  const cli = fileURLToPath(new URL("renfo-monitor.js", import.meta.url));
  const monitor = (...args) => JSON.parse(execFileSync(process.execPath, [cli, ...args], { encoding: "utf8" }));
  const connection = monitor("status");
  if (!connection.configured) throw new Error("A configured Renfo Bot connection is required to submit.");
  if (connection.activeRun || connection.requests.some(request => request.state === "pending"))
    throw new Error("A previous monitor run needs to finish before starting discovery.");
  const directory = mkdtempSync(join(tmpdir(), "renfo-discovery-"));
  const file = join(directory, "candidate.json");
  let run;
  let staged;
  let sent;
  try {
    writeFileSync(file, JSON.stringify({ ...candidate, organizerClaim: "The organizer publishes the event venue, four opening days, and public hours on its vendor registration page." }), { mode: 0o600 });
    run = monitor("begin-discovery").id;
    staged = monitor("stage-discovery", run, file);
    sent = monitor("send", run, staged.key);
    if (sent.state !== "completed") throw new Error("The proposal could not be confirmed. Resume the journaled request before retrying.");
    return sent.response.id;
  } finally {
    rmSync(file, { force: true });
    rmdirSync(directory);
    if (run && (!staged || sent?.state === "completed")) monitor("end", run);
  }
}

async function main() {
  const [html, catalogJson] = await Promise.all([readBounded(sourceUrl), readBounded(catalogUrl)]);
  const candidate = readSpaceCoastAnnouncement(html);
  if (!candidate) throw new Error("Organizer format changed; no candidate prepared.");
  const catalog = JSON.parse(catalogJson);
  if (!Array.isArray(catalog) || !catalog.length) throw new Error("Live catalog unavailable.");
  const { proposedFestival: festival, scheduleProposal } = candidate;
  if (scheduleProposal.season.endDate < new Date().toISOString().slice(0, 10)) {
    console.log("Organizer dates have passed; no upcoming candidate.");
    return;
  }
  const duplicate = catalog.some(row => identity(row.name) === identity(festival.name) ||
    (identity(row.address) === identity(festival.address) && identity(row.state) === identity(festival.state)));
  const proposalId = !duplicate && process.argv.includes("--submit") ? submitCandidate(candidate) : null;
  console.log(JSON.stringify({ outcome: duplicate ? "possible_catalog_match" : proposalId ? "submitted_for_review" : "organizer_candidate",
    name: festival.name, city: festival.city, sourceUrl, openings: scheduleProposal.dates.map(({ startDate, openingTime, closingTime }) => ({ startDate, openingTime, closingTime })),
    ...(proposalId ? { proposalId } : {}), writes: proposalId ? 1 : 0 }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
