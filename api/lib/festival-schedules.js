// Schedule contracts are independent of the legacy flat festival feed.
import { normalizeFestivalId, normalizeSubmissionId } from "./festival-submissions.js";

export class ScheduleError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export function isCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isTimezone(value) {
  if (typeof value !== "string" || !value || value.length > 100) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

export function festivalLocalDate(now, timezone) {
  if (!isTimezone(timezone)) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function requireObject(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some((key) => !keys.includes(key))) {
    throw new ScheduleError("invalid_schedule_fields");
  }
}

function text(value, max, required = false) {
  if (value == null && !required) return null;
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) {
    throw new ScheduleError("invalid_schedule_text");
  }
  return value.trim() || null;
}

function date(value, required = false) {
  if (value == null && !required) return null;
  if (!isCalendarDate(value)) throw new ScheduleError("invalid_schedule_date");
  return value;
}

function time(value) {
  if (value == null) return null;
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) {
    throw new ScheduleError("invalid_schedule_time");
  }
  return value.length === 5 ? `${value}:00` : value;
}

function choice(value, choices) {
  if (!choices.includes(value)) throw new ScheduleError("invalid_schedule_status");
  return value;
}

function url(value) {
  const result = text(value, 2000);
  if (result == null) return null;
  try {
    if (!["http:", "https:"].includes(new URL(result).protocol)) throw new Error();
  } catch {
    throw new ScheduleError("invalid_source_url");
  }
  return result;
}

export function normalizeSeason(raw) {
  requireObject(raw, ["label", "year", "startDate", "endDate", "dateStatus", "eventStatus",
    "scheduleCompleteness", "timezone", "ticketUrl"]);
  const result = {
    label: text(raw.label, 200, true),
    year: raw.year ?? null,
    startDate: date(raw.startDate), endDate: date(raw.endDate),
    dateStatus: choice(raw.dateStatus, ["tbd", "partial", "confirmed"]),
    eventStatus: choice(raw.eventStatus, ["scheduled", "postponed", "cancelled"]),
    scheduleCompleteness: choice(raw.scheduleCompleteness, ["unknown", "partial", "complete"]),
    timezone: raw.timezone,
    ticketUrl: url(raw.ticketUrl),
  };
  if (!isTimezone(result.timezone)) throw new ScheduleError("invalid_timezone");
  if (result.year != null && (!Number.isInteger(result.year) || result.year < 1500 || result.year > 2500)) {
    throw new ScheduleError("invalid_season_year");
  }
  const { startDate, endDate, dateStatus } = result;
  if ((startDate && endDate && startDate > endDate) ||
      (dateStatus === "confirmed" && (!startDate || !endDate)) ||
      (dateStatus === "tbd" && (startDate || endDate)) ||
      (dateStatus === "partial" && Boolean(startDate) === Boolean(endDate))) {
    throw new ScheduleError("invalid_season_range");
  }
  return result;
}

function normalizeOpening(raw) {
  requireObject(raw, ["id", "startDate", "endDate", "openingTime", "closingTime", "lastEntryTime",
    "eventType", "theme", "themeDescription", "icon", "status", "minimumAge", "admissionType", "ticketUrl"]);
  const result = {
    id: raw.id == null ? null : normalizeFestivalId(raw.id),
    startDate: date(raw.startDate, true), endDate: date(raw.endDate, true),
    openingTime: time(raw.openingTime), closingTime: time(raw.closingTime),
    lastEntryTime: time(raw.lastEntryTime),
    eventType: choice(raw.eventType, ["general_admission", "after_hours", "school_day", "camping", "special_event"]),
    ...(Object.hasOwn(raw, "icon") ? { icon: raw.icon == null ? null : choice(raw.icon, ["calendar-days", "beer", "anchor", "shield", "crown", "sparkles", "tree-pine", "music", "tent", "swords", "ghost", "flag"]) } : {}),
    theme: text(raw.theme, 200), themeDescription: text(raw.themeDescription, 2000),
    status: choice(raw.status, ["scheduled", "postponed", "cancelled"]),
    minimumAge: raw.minimumAge ?? null,
    admissionType: choice(raw.admissionType, ["free", "included", "separate_ticket", "unknown"]),
    ticketUrl: url(raw.ticketUrl),
  };
  if (raw.id != null && result.id == null) throw new ScheduleError("invalid_date_id");
  if (result.minimumAge != null && (!Number.isInteger(result.minimumAge) || result.minimumAge < 0 || result.minimumAge > 120)) {
    throw new ScheduleError("invalid_minimum_age");
  }
  if (result.endDate < result.startDate ||
      (result.startDate === result.endDate && result.openingTime && result.closingTime &&
       result.openingTime >= result.closingTime)) throw new ScheduleError("invalid_opening_range");
  // An entry cutoff has no date component: only allow it on same-day sessions.
  if (result.lastEntryTime && (result.startDate !== result.endDate || !result.openingTime || !result.closingTime ||
      result.lastEntryTime < result.openingTime || result.lastEntryTime > result.closingTime)) {
    throw new ScheduleError("invalid_last_entry_time");
  }
  return result;
}

export function normalizeScheduleProposal(body) {
  requireObject(body, ["festivalId", "seasonId", "expectedVersion", "season", "dates", "evidence", "submissionNotes"]);
  const festivalId = normalizeFestivalId(body.festivalId);
  const seasonId = body.seasonId == null ? null : normalizeSubmissionId(body.seasonId);
  if (!festivalId || (body.seasonId != null && !seasonId)) throw new ScheduleError("invalid_schedule_target");
  if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0) throw new ScheduleError("invalid_expected_version");
  const season = normalizeSeason(body.season);
  if (!Array.isArray(body.dates) || body.dates.length > 400) throw new ScheduleError("invalid_schedule_dates");
  const dates = body.dates.map(normalizeOpening);
  const ids = dates.filter((entry) => entry.id != null).map((entry) => entry.id);
  if (new Set(ids).size !== ids.length || (!seasonId && ids.length)) throw new ScheduleError("invalid_date_id");
  const signatures = dates.map((entry) => JSON.stringify([
    entry.startDate, entry.endDate, entry.openingTime, entry.closingTime, entry.eventType,
  ]));
  if (new Set(signatures).size !== signatures.length) throw new ScheduleError("duplicate_schedule_date");
  for (const entry of dates) {
    if (entry.eventType !== "general_admission") continue;
    if ((season.startDate && entry.startDate < season.startDate) ||
        (season.endDate && entry.endDate > season.endDate)) throw new ScheduleError("date_outside_season");
  }
  if ((season.scheduleCompleteness === "unknown" && dates.length) ||
      (season.scheduleCompleteness === "complete" &&
       (season.dateStatus !== "confirmed" || !dates.some((entry) => entry.eventType === "general_admission")))) {
    throw new ScheduleError("invalid_schedule_completeness");
  }
  if (season.scheduleCompleteness === "complete") {
    const general = dates.filter((entry) => entry.eventType === "general_admission" && entry.status === "scheduled");
    if (!general.length || general.map((entry) => entry.startDate).sort()[0] !== season.startDate ||
        general.map((entry) => entry.endDate).sort().at(-1) !== season.endDate) {
      throw new ScheduleError("complete_schedule_bounds_mismatch");
    }
  }
  if (!Array.isArray(body.evidence) || body.evidence.length < 1 || body.evidence.length > 20) {
    throw new ScheduleError("evidence_required");
  }
  const evidence = body.evidence.map((item) => {
    requireObject(item, ["url", "sourceType", "excerpt", "publishedAt"]);
    const sourceUrl = url(item.url);
    if (!sourceUrl) throw new ScheduleError("invalid_source_url");
    const publishedAt = item.publishedAt ?? null;
    if (publishedAt != null && (typeof publishedAt !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(publishedAt) || !Number.isFinite(Date.parse(publishedAt)))) {
      throw new ScheduleError("invalid_publication_timestamp");
    }
    return { url: sourceUrl, sourceType: choice(item.sourceType,
      ["festival_website", "official_social", "organizer", "ticketing", "other"]),
    excerpt: text(item.excerpt, 2000, true), publishedAt };
  });
  return { festivalId, seasonId, expectedVersion: body.expectedVersion, season, dates, evidence,
    submissionNotes: text(body.submissionNotes, 2000) };
}

export function normalizeNewFestivalSchedule(body) {
  requireObject(body, ["season", "dates", "evidence", "submissionNotes"]);
  const { season, dates, evidence, submissionNotes } =
    normalizeScheduleProposal({ ...body, festivalId: 1, seasonId: null, expectedVersion: 0 });
  return { season, dates, evidence, submissionNotes };
}
