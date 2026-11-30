import { normalizeNewFestivalSchedule } from "./festival-schedules.js";
import { sanitizeProposedFestivalForCreate } from "./festival-submissions.js";
export const sourceUrl = "https://spacecoastrenaissancefair.com/vendor-registration";

const MAX_BYTES = 512 * 1024;
const months = "January February March April May June July August September October November December".split(" ");

export async function readBounded(url, fetcher = fetch) {
  const response = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(12000) });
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
