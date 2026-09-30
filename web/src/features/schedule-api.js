// @ts-check
import { requestAuthenticatedJson } from "../lib/authenticated-request.js";

async function publicRequest(url) {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body?.error || "Could not load festival schedule.");
  return body;
}

export async function readAllPages(request, path) {
  const items = [];
  let offset = 0;
  let first;
  do {
    const page = await request(
      `${path}${path.includes("?") ? "&" : "?"}limit=100&offset=${offset}`,
    );
    first ??= page;
    if (!Array.isArray(page?.items)) throw new Error("Invalid schedule response.");
    items.push(...page.items);
    const next = page.nextOffset;
    if (next != null && (!Number.isSafeInteger(next) || next <= offset))
      throw new Error("Invalid schedule pagination.");
    offset = next;
  } while (offset != null);
  return { ...first, items };
}

export function readFestivalSeasons(id) {
  return readAllPages(
    publicRequest,
    `/api/v1/festivals/${encodeURIComponent(id)}/seasons`,
  );
}

export function readSeasonDates(id) {
  return readAllPages(publicRequest, `/api/v1/seasons/${encodeURIComponent(id)}/dates`);
}

function authenticated(getAccessToken, url, options = {}) {
  return requestAuthenticatedJson({
    getAccessToken,
    url,
    missingTokenMessage: "Sign in before submitting or reviewing schedules.",
    errorMessage: "Schedule request failed with status",
    ...options,
  });
}

export async function fetchScheduleSubmissions(
  getAccessToken,
  admin = false,
  status = "pending",
) {
  const path = `/api/v1/${admin ? "admin/" : ""}schedule-submissions${status && status !== "all" ? `?status=${encodeURIComponent(status)}` : ""}`;
  const { items } = await readAllPages((url) => authenticated(getAccessToken, url), path);
  return items.map((row) => ({
    ...row,
    submissionType: "schedule",
    createdAt: row.created_at,
    submittedBy: row.submitted_by,
    reviewedAt: row.reviewed_at,
    reviewNotes: row.review_notes,
    submissionNotes: row.proposal?.submissionNotes,
  }));
}

export function submitSchedule(getAccessToken, proposal, key) {
  return authenticated(getAccessToken, "/api/v1/schedule-submissions", {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: proposal,
  });
}

export function reviewSchedule(getAccessToken, id, decision, reviewNotes) {
  return authenticated(
    getAccessToken,
    `/api/v1/admin/schedule-submissions/${encodeURIComponent(id)}/${decision}`,
    {
      method: "POST",
      body: { reviewNotes },
    },
  );
}

export function seasonToForm(row = {}) {
  return {
    label: row.label ?? "",
    year: row.year ?? null,
    startDate: row.start_date ?? null,
    endDate: row.end_date ?? null,
    dateStatus: row.date_status ?? "tbd",
    eventStatus: row.event_status ?? "scheduled",
    scheduleCompleteness: row.schedule_completeness ?? "unknown",
    timezone: row.timezone ?? "",
    ticketUrl: row.ticket_url ?? null,
  };
}

export function openingToForm(row) {
  return {
    id: row.id,
    startDate: row.start_date,
    endDate: row.end_date,
    openingTime: row.opening_time,
    closingTime: row.closing_time,
    lastEntryTime: row.last_entry_time,
    eventType: row.event_type,
    icon: row.icon ?? null,
    theme: row.theme,
    themeDescription: row.theme_description,
    status: row.event_status,
    minimumAge: row.minimum_age,
    admissionType: row.admission_type,
    ticketUrl: row.ticket_url,
  };
}
