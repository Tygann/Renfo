import { readFestivalSeasons, readSeasonDates } from "./festival-schedules.js";
import { readBounded } from "../lib/monitor-discovery-source.js";

const marylandSource = "https://rennfest.com/";
const months = "January February March April May June July August September October November December".split(" ");

export async function proposeMonitorSchedule(env, source, submit) {
  if (!submit || source.festivalId !== 7 || source.scope !== "schedule" || source.url !== marylandSource) return null;
  const html = await readBounded(source.url);
  const announcements = new Set(Array.from(html.matchAll(/<strong>([A-Za-z]+\s+[\d,\s;&A-Za-z]{1,300},\s*20\d{2})<\/strong>\s*<br\s*\/?>\s*10am to 7pm\s*<\/span>/gi),
    match => match[1].replace(/&amp;\s*/g, "").replace(/\s+/g, " ")));
  if (announcements.size !== 1) return { outcome: "schedule_needs_review" };
  const announcement = [...announcements][0];
  const [, listed, yearText] = announcement.match(/^(.+),\s*(20\d{2})$/);
  const year = Number(yearText);
  const days = [];
  for (const group of listed.split(";")) {
    const match = group.trim().match(/^([A-Za-z]+) (\d{1,2}(?:,\s*\d{1,2})*)$/);
    const month = months.indexOf(match?.[1]) + 1;
    if (!month) return { outcome: "schedule_needs_review" };
    for (const day of match[2].split(",")) {
      const date = `${year}-${String(month).padStart(2, "0")}-${day.trim().padStart(2, "0")}`;
      const parsed = new Date(date);
      if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || date <= (days.at(-1) ?? ""))
        return { outcome: "schedule_needs_review" };
      days.push(date);
    }
  }
  if (days.at(-1) < new Date().toISOString().slice(0, 10)) return { outcome: "schedule_ended" };

  const catalog = await readFestivalSeasons(env, source.festivalId);
  const matching = catalog.items.filter(season => season.year === year ||
    season.start_date?.startsWith(`${year}-`) || season.end_date?.startsWith(`${year}-`));
  if (catalog.nextOffset !== null || matching.length > 1) return { outcome: "schedule_requires_comparison" };
  if (matching.length === 1) {
    const season = matching[0];
    if (season.date_status !== "confirmed" || season.event_status !== "scheduled" ||
        season.schedule_completeness !== "complete" || season.start_date !== days[0] || season.end_date !== days.at(-1))
      return { outcome: "schedule_requires_comparison" };
    const catalogDates = await readSeasonDates(env, season.id);
    const openings = catalogDates.items.filter(day => day.event_type === "general_admission");
    const same = catalogDates.nextOffset === null && openings.length === days.length && openings.every((day, index) =>
      day.start_date === days[index] && day.end_date === days[index] && day.event_status === "scheduled" &&
      day.opening_time === "10:00:00" && day.closing_time === "19:00:00");
    return { outcome: same ? "schedule_matches_catalog" : "schedule_requires_comparison" };
  }

  const scheduleProposal = { festivalId: source.festivalId, expectedVersion: catalog.scheduleVersion,
    season: { label: yearText, year, startDate: days[0], endDate: days.at(-1), timezone: "America/New_York",
      dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "complete" },
    dates: days.map(day => ({ startDate: day, endDate: day, openingTime: "10:00", closingTime: "19:00",
      eventType: "general_admission", status: "scheduled", admissionType: "unknown" })),
    evidence: [{ url: source.url, sourceType: "festival_website", excerpt: `${listed} ${yearText}. 10am to 7pm.` }] };
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(`renfo-monitor-schedule:${source.festivalId}:${year}`));
  const hex = Array.from(new Uint8Array(digest).slice(0, 16), value => value.toString(16).padStart(2, "0")).join("");
  const key = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
  const response = await submit("/api/festival-edits", { key, proposal: { festivalId: source.festivalId, proposedChanges: {}, scheduleProposal } });
  if (response.status === 409 && (await response.json()).error === "idempotency_conflict")
    return { outcome: "schedule_requires_comparison" };
  if (!response.ok) throw new Error(`Schedule proposal request failed (${response.status}).`);
  return { outcome: "schedule_proposal_recorded", proposalId: (await response.json()).id };
}
