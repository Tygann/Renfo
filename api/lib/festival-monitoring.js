import { ScheduleError } from "./festival-schedules.js";
import { normalizeFestivalId, normalizeSubmissionId } from "./festival-submissions.js";

export function normalizeMonitoringCheck(body) {
  const keys = ["festivalId", "scope", "outcome", "announcementFingerprint", "sourceUrls", "submissionId", "editSubmissionId", "notes", "nextCheckAt"];
  if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some((key) => !keys.includes(key))) throw new ScheduleError("invalid_monitoring_fields");
  const festivalId = normalizeFestivalId(body.festivalId);
  const submissionId = body.submissionId == null ? null : normalizeSubmissionId(body.submissionId);
  const editSubmissionId = body.editSubmissionId == null ? null : normalizeSubmissionId(body.editSubmissionId);
  const scope = body.scope ?? "schedule";
  if (!festivalId || (body.submissionId != null && !submissionId) || (body.editSubmissionId != null && !editSubmissionId)) throw new ScheduleError("invalid_monitoring_target");
  if (!["schedule", "details"].includes(scope)) throw new ScheduleError("invalid_monitoring_scope");
  if (!["unchanged", "submitted", "needs_review", "unavailable", "error"].includes(body.outcome)) throw new ScheduleError("invalid_monitoring_outcome");
  if ((submissionId && editSubmissionId) || (scope === "details" && submissionId) ||
    (body.outcome === "submitted" && !(scope === "schedule" ? submissionId || editSubmissionId : editSubmissionId))) throw new ScheduleError("invalid_submission_reference");
  for (const [key, max] of [["announcementFingerprint", 200], ["notes", 2000]]) {
    if (body[key] != null && (typeof body[key] !== "string" || !body[key].trim() || body[key].length > max)) throw new ScheduleError("invalid_monitoring_text");
  }
  if (!Array.isArray(body.sourceUrls) || body.sourceUrls.length > 20) throw new ScheduleError("invalid_source_urls");
  for (const source of body.sourceUrls) {
    try { if (typeof source !== "string" || source.length > 2000 || !["http:", "https:"].includes(new URL(source).protocol)) throw new Error(); }
    catch { throw new ScheduleError("invalid_source_url"); }
  }
  if (typeof body.nextCheckAt !== "string" || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(body.nextCheckAt) || !Number.isFinite(Date.parse(body.nextCheckAt))) throw new ScheduleError("invalid_next_check");
  return { festivalId, scope, outcome: body.outcome, announcementFingerprint: body.announcementFingerprint ?? null,
    sourceUrls: body.sourceUrls, submissionId, editSubmissionId, notes: body.notes ?? null, nextCheckAt: new Date(body.nextCheckAt).toISOString() };
}
