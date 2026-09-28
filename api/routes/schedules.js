import { authService } from "../domain/auth.js";
import { invalidateFestivalFeedCache } from "../domain/festival-feed-cache.js";
import { listScheduleSubmissions, listMonitoring, readFestivalSeasons, readSeason, readSeasonDates, scheduleRpc } from "../domain/festival-schedules.js";
import { normalizeMonitoringCheck } from "../lib/festival-monitoring.js";
import { normalizeFestivalId, normalizeSubmissionId } from "../lib/festival-submissions.js";
import { normalizeScheduleProposal, ScheduleError } from "../lib/festival-schedules.js";
import { jsonResponse, readJsonBody } from "../lib/http.js";

function page(url) {
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Number(url.searchParams.get("limit") ?? 100);
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) throw new ScheduleError("invalid_pagination");
  return { offset, limit };
}

export async function handleScheduleRequest(request, env, corsHeaders, ctx) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "");
  try {
    const festival = path.match(/^\/api\/v1\/festivals\/(\d+)\/seasons$/);
    const season = path.match(/^\/api\/v1\/seasons\/([^/]+)(\/dates)?$/);
    if (festival || season) {
      if (request.method !== "GET") throw new ScheduleError("method_not_allowed", 405);
      const { offset, limit } = page(url);
      if (festival) {
        const id = normalizeFestivalId(festival[1]);
        if (!id) throw new ScheduleError("invalid_festival_id");
        return jsonResponse(200, await readFestivalSeasons(env, id, offset, limit), corsHeaders);
      }
      const id = normalizeSubmissionId(season[1]);
      if (!id) throw new ScheduleError("invalid_season_id");
      return jsonResponse(200, await (season[2] ? readSeasonDates(env, id, offset, limit) : readSeason(env, id)), corsHeaders);
    }
    const isAdmin = path.startsWith("/api/v1/admin/");
    const collection = /^\/api\/v1\/(admin\/)?schedule-submissions$/.test(path);
    const review = path.match(/^\/api\/v1\/admin\/schedule-submissions\/([^/]+)\/(approve|reject)$/);
    const monitoring = path.match(/^\/api\/v1\/monitoring\/(state|checks)$/);
    if (!collection && !review && !monitoring) throw new ScheduleError("not_found", 404);
    if (monitoring && !(request.method === "GET" || (request.method === "POST" && monitoring[1] === "checks"))) throw new ScheduleError("method_not_allowed", 405);
    if ((review && request.method !== "POST") || (collection && !["GET", "POST"].includes(request.method)) || (isAdmin && collection && request.method !== "GET")) throw new ScheduleError("method_not_allowed", 405);
    const auth = await (isAdmin ? authService.requireReviewer : authService.requireAuthenticatedUser)(request, env, corsHeaders);
    if (auth.errorResponse) return auth.errorResponse;
    if (monitoring && request.method === "GET") {
      const rawId = url.searchParams.get("festivalId");
      const festivalId = rawId == null ? null : normalizeFestivalId(rawId);
      if (rawId != null && !festivalId) throw new ScheduleError("invalid_festival_id");
      const scope = url.searchParams.get("scope") ?? "schedule";
      if (!["schedule", "details"].includes(scope)) throw new ScheduleError("invalid_monitoring_scope");
      return jsonResponse(200, await listMonitoring(env, auth.accessToken, { ...page(url), festivalId, scope, userId: auth.user.id, history: monitoring[1] === "checks" }), corsHeaders);
    }
    if (collection && request.method === "GET") {
      const status = url.searchParams.get("status");
      if (status && !["pending", "approved", "rejected"].includes(status)) throw new ScheduleError("invalid_status");
      return jsonResponse(200, await listScheduleSubmissions(env, auth.accessToken, { ...page(url), status, userId: isAdmin ? null : auth.user.id }), corsHeaders);
    }
    // A bounded read avoids accepting unbounded agent payloads into memory.
    const reader = request.body?.getReader();
    if (!reader) throw new ScheduleError("invalid_json_body");
    const chunks = []; let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 256 * 1024) { await reader.cancel(); throw new ScheduleError("body_too_large", 413); }
      chunks.push(value);
    }
    const body = await readJsonBody(new Response(new Blob(chunks)));
    if (!body) throw new ScheduleError("invalid_json_body");
    if (review) {
      const id = normalizeSubmissionId(review[1]);
      if (!id || Object.keys(body).some((key) => key !== "reviewNotes") || (body.reviewNotes != null && (typeof body.reviewNotes !== "string" || body.reviewNotes.length > 2000))) throw new ScheduleError("invalid_review");
      const result = await scheduleRpc(env, "review_festival_schedule", { p_submission: id, p_actor: auth.user.id, p_action: review[2], p_notes: body.reviewNotes ?? null });
      ctx.waitUntil(invalidateFestivalFeedCache(request, env).catch((error) => console.error("Schedule cache invalidation failed", error)));
      return jsonResponse(200, result, corsHeaders);
    }
    const key = normalizeSubmissionId(request.headers.get("Idempotency-Key"));
    if (!key) throw new ScheduleError("idempotency_key_required");
    if (monitoring) {
      const check = normalizeMonitoringCheck(body);
      return jsonResponse(200, await scheduleRpc(env, "record_festival_monitoring_check", { p_actor: auth.user.id, p_key: key, p_check: check }), corsHeaders);
    }
    const proposal = normalizeScheduleProposal(body);
    const result = await scheduleRpc(env, "submit_festival_schedule", { p_actor: auth.user.id, p_key: key, p_proposal: proposal });
    return jsonResponse(200, result, corsHeaders);
  } catch (error) {
    if (error instanceof ScheduleError) return jsonResponse(error.status, { error: error.code }, corsHeaders);
    console.error("Schedule request failed", error);
    return jsonResponse(503, { error: "schedule_service_unavailable" }, corsHeaders);
  }
}
