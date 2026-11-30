import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalizeNewFestivalSchedule } from "../lib/festival-schedules.js";
import { sanitizeProposedFestivalForCreate } from "../lib/festival-submissions.js";

const sourceUrl = "https://spacecoastrenaissancefair.com/vendor-registration";
const catalogUrl = "https://www.renfo.app/api/festivals";
const MAX_BYTES = 512 * 1024;
const months = "January February March April May June July August September October November December".split(" ");

async function readBounded(url) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(12000) });
  if (!response.ok || !response.body || response.headers.get("X-Renfo-Data-State") === "stale")
    throw new Error(`Source unavailable: ${new URL(url).hostname} (HTTP ${response.status}).`);
  const decoder = new TextDecoder();
  let size = 0;
  let result = "";
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new Error("Source exceeded the pilot download limit.");
    result += decoder.decode(chunk, { stream: true });
  }
  return result + decoder.decode();
}

function localTime(hour, minute, period) {
  return `${String(Number(hour) % 12 + (period.toUpperCase() === "PM" ? 12 : 0)).padStart(2, "0")}:${minute}`;
}

export function readSpaceCoastAnnouncement(html) {
  const text = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ").replace(/&(?:amp|nbsp);/gi, " ").replace(/[–—]/g, "-").replace(/\s+/g, " ");
  if (!/Space Coast Renaissance Fair Vendor Application/i.test(text)) return null;
  const venue = text.match(/Event Location:\s*Space Coast Daily Park,\s*(5775 Stadium Parkway),\s*(Viera),\s*(FL)\s*(32940)/i);
  const schedule = text.match(/Event Dates\s*Times:\s*([A-Za-z]+)\s+(\d{1,2})\s*-\s*(\d{1,2})\s+and\s+([A-Za-z]+)\s+(\d{1,2})\s*-\s*(\d{1,2}),\s*(20\d{2})\s+(\d{1,2}):(\d{2})\s*(AM|PM)\s*-\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!venue || !schedule) return null;
  const [, firstMonth, firstDay, secondDay, secondMonth, thirdDay, fourthDay, year, oh, om, op, ch, cm, cp] = schedule;
  if (![oh, ch].every(hour => Number(hour) >= 1 && Number(hour) <= 12)) return null;
  const date = (month, day) => {
    const index = months.findIndex(value => value.toLowerCase() === month.toLowerCase());
    return `${year}-${String(index + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
  };
  const days = [date(firstMonth, firstDay), date(firstMonth, secondDay), date(secondMonth, thirdDay), date(secondMonth, fourthDay)];
  if (Number(secondDay) !== Number(firstDay) + 1 || Number(fourthDay) !== Number(thirdDay) + 1 ||
      new Set(days).size !== 4 || days.join() !== [...days].sort().join()) return null;
  const { value: proposedFestival, error } = sanitizeProposedFestivalForCreate({ name: "Space Coast Renaissance Fair",
    address: venue[1], city: venue[2], state: venue[3], zip: venue[4], website: new URL("/", sourceUrl).href });
  if (error) throw new Error(error);
  const scheduleProposal = normalizeNewFestivalSchedule({ season: { label: year, year: Number(year), startDate: days[0],
    endDate: days.at(-1), timezone: "America/New_York", dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "complete" },
  dates: days.map(day => ({ startDate: day, endDate: day, openingTime: localTime(oh, om, op), closingTime: localTime(ch, cm, cp),
    eventType: "general_admission", status: "scheduled", admissionType: "unknown" })),
  evidence: [{ url: sourceUrl, sourceType: "organizer", excerpt: schedule[0] }] });
  return { proposedFestival, scheduleProposal, sourceUrl };
}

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
