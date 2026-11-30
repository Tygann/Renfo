import { readFestivalSeasons, readSeasonDates } from "./festival-schedules.js";
import { normalizeScheduleProposal, ScheduleError } from "../lib/festival-schedules.js";
import { readBounded } from "../lib/monitor-discovery-source.js";

const marylandSource = "https://rennfest.com/";
const months = "January February March April May June July August September October November December".split(" ");

function localTime(hour, minute = "00", period) {
  return `${String(Number(hour) % 12 + (period.toLowerCase() === "pm" ? 12 : 0)).padStart(2, "0")}:${minute}`;
}

export async function proposeMonitorSchedule(env, source, submit) {
  if (!submit || source.festivalId !== 7 || source.scope !== "schedule" || source.url !== marylandSource) return null;
  const html = await readBounded(source.url);
  const announcements = new Map(Array.from(html.matchAll(/<strong>([A-Za-z]+\s+[\d,\s;&A-Za-z]{1,300},\s*20\d{2})<\/strong>\s*<br\s*\/?>\s*((1[0-2]|[1-9])(?::([0-5]\d))?\s*(am|pm)\s+to\s+(1[0-2]|[1-9])(?::([0-5]\d))?\s*(am|pm))\s*<\/span>/gi),
    ([, text, hours, oh, om, op, ch, cm, cp]) => {
      const announcement = text.replace(/&amp;\s*/g, "").replace(/\s+/g, " ");
      const opening = localTime(oh, om, op);
      const closing = localTime(ch, cm, cp);
      return [JSON.stringify([announcement, opening, closing]), { announcement, hours, opening, closing }];
    }));
  if (announcements.size !== 1) return { outcome: "schedule_needs_review" };
  const { announcement, hours, opening, closing } = announcements.values().next().value;
  if (opening >= closing) return { outcome: "schedule_needs_review" };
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
  const season = matching[0];
  let dates = days.map(day => ({ startDate: day, endDate: day, openingTime: opening, closingTime: closing,
    eventType: "general_admission", status: "scheduled", admissionType: "unknown" }));
  if (season) {
    if (season.date_status !== "confirmed" || season.event_status !== "scheduled" || season.timezone !== "America/New_York" ||
        season.schedule_completeness !== "complete" || season.start_date !== days[0] || season.end_date !== days.at(-1))
      return { outcome: "schedule_requires_comparison" };
    const catalogDates = await readSeasonDates(env, season.id);
    const openings = catalogDates.items.filter(day => day.event_type === "general_admission");
    if (catalogDates.nextOffset !== null || openings.length !== days.length || openings.some((day, index) =>
      day.start_date !== days[index] || day.end_date !== days[index] || day.event_status !== "scheduled"))
      return { outcome: "schedule_requires_comparison" };
    if (openings.every(day => day.opening_time === `${opening}:00` && day.closing_time === `${closing}:00`))
      return { outcome: "schedule_matches_catalog" };
    // Previously different hours may reflect per-day exceptions. Retain them for review.
    if (new Set(openings.map(day => `${day.opening_time}:${day.closing_time}`)).size !== 1 ||
        openings.some(day => day.last_entry_time)) return { outcome: "schedule_requires_comparison" };
    dates = catalogDates.items.map(day => ({ id: day.id, startDate: day.start_date, endDate: day.end_date,
      openingTime: day.event_type === "general_admission" ? opening : day.opening_time,
      closingTime: day.event_type === "general_admission" ? closing : day.closing_time,
      lastEntryTime: day.last_entry_time, eventType: day.event_type, status: day.event_status,
      theme: day.theme, themeDescription: day.theme_description, admissionType: day.admission_type,
      minimumAge: day.minimum_age, ticketUrl: day.ticket_url }));
  }

  const scheduleProposal = { festivalId: source.festivalId, seasonId: season?.id, expectedVersion: catalog.scheduleVersion,
    season: { label: season?.label ?? yearText, year, startDate: days[0], endDate: days.at(-1), timezone: "America/New_York", ticketUrl: season?.ticket_url,
      dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "complete" },
    dates, evidence: [{ url: source.url, sourceType: "festival_website", excerpt: `${listed} ${yearText}. ${hours}.` }] };
  try {
    normalizeScheduleProposal(scheduleProposal);
  } catch (error) {
    if (error instanceof ScheduleError) return { outcome: "schedule_requires_comparison" };
    throw error;
  }
  const target = season ? `${season.id}:${catalog.scheduleVersion}` : year;
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(`renfo-monitor-schedule:${source.festivalId}:${target}`));
  const hex = Array.from(new Uint8Array(digest).slice(0, 16), value => value.toString(16).padStart(2, "0")).join("");
  const key = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
  const response = await submit("/api/festival-edits", { key, proposal: { festivalId: source.festivalId, proposedChanges: {}, scheduleProposal } });
  if (response.status === 409 && (await response.json()).error === "idempotency_conflict")
    return { outcome: "schedule_requires_comparison" };
  if (!response.ok) throw new Error(`Schedule proposal request failed (${response.status}).`);
  return { outcome: "schedule_proposal_recorded", proposalId: (await response.json()).id };
}
