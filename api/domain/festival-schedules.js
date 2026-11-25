import { ScheduleError } from "../lib/festival-schedules.js";
import {
  buildSupabaseAdminHeaders, buildSupabaseRequestHeaders, buildSupabaseRpcUrl,
  buildSupabaseTableUrl, buildSupabaseUserAuthHeaders, getSupabasePublicApiKey,
} from "../lib/supabase.js";

const conflictErrors = new Set(["idempotency_conflict", "stale_schedule_version", "submission_not_pending",
  "duplicate_season", "existing_dates_must_be_retained"]);

async function send(url, options) {
  let response;
  try { response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) }); }
  catch { throw new ScheduleError("schedule_service_unavailable", 503); }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const code = body?.message;
    if (conflictErrors.has(code)) throw new ScheduleError(code, 409);
    if (["season_not_found", "festival_not_found", "submission_not_found"].includes(code)) throw new ScheduleError(code, 404);
    if (code === "reviewer_role_required") throw new ScheduleError(code, 403);
    if (/^(invalid_|date_outside_season$)/.test(code ?? "")) throw new ScheduleError(code);
    throw new ScheduleError("schedule_service_unavailable", 503);
  }
  return body;
}

async function table(env, name, params, token) {
  const url = buildSupabaseTableUrl(env, name);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  const key = getSupabasePublicApiKey(env);
  return send(url, { headers: token ? buildSupabaseUserAuthHeaders(key, token) : buildSupabaseRequestHeaders(key) });
}

export async function readFestivalSeasons(env, festivalId, offset = 0, limit = 100) {
  const festivals = await table(env, "festivals", { select: "id,schedule_version,legacy_season_id", id: `eq.${festivalId}`, is_published: "not.is.false", limit: 1 });
  if (!festivals?.length) throw new ScheduleError("festival_not_found", 404);
  const items = await table(env, "festival_seasons", { select: "*", festival_id: `eq.${festivalId}`, order: "start_date.desc.nullslast,id", offset, limit: limit + 1 });
  return { festivalId, scheduleVersion: festivals[0].schedule_version, legacySeasonId: festivals[0].legacy_season_id,
    items: items.slice(0, limit), nextOffset: items.length > limit ? offset + limit : null };
}

export async function readSeason(env, seasonId) {
  const items = await table(env, "festival_seasons", { select: "*", id: `eq.${seasonId}`, limit: 1 });
  if (!items?.length) throw new ScheduleError("season_not_found", 404);
  return items[0];
}

export async function readSeasonDates(env, seasonId, offset = 0, limit = 100) {
  await readSeason(env, seasonId);
  const items = await table(env, "festival_dates", { select: "*", season_id: `eq.${seasonId}`, record_kind: "eq.opening", order: "start_date,opening_time.nullsfirst,id", offset, limit: limit + 1 });
  return { items: items.slice(0, limit), nextOffset: items.length > limit ? offset + limit : null };
}

export async function listScheduleSubmissions(env, token, { offset, limit, status, userId }) {
  const params = { select: "*", parent_edit_submission_id: "is.null", parent_create_submission_id: "is.null", order: "created_at.desc,id", offset, limit: limit + 1 };
  if (status) params.status = `eq.${status}`;
  if (userId) params.submitted_by = `eq.${userId}`;
  const items = await table(env, "festival_schedule_submissions", params, token);
  return { items: items.slice(0, limit), nextOffset: items.length > limit ? offset + limit : null };
}

export async function scheduleRpc(env, name, args) {
  const headers = buildSupabaseAdminHeaders(env);
  headers.set("Content-Type", "application/json");
  return send(buildSupabaseRpcUrl(env, name), { method: "POST", headers, body: JSON.stringify(args) });
}

export async function listMonitoring(env, token, { userId, history, festivalId, scope, offset, limit }) {
  const params = { select: "*", actor_id: `eq.${userId}`, offset, limit: limit + 1,
    order: history ? "checked_at.desc,id" : "next_check_at,festival_id" };
  if (festivalId) params.festival_id = `eq.${festivalId}`;
  params.scope = `eq.${scope}`;
  const items = await table(env, history ? "festival_monitoring_checks" : "festival_monitoring_state", params, token);
  return { items: items.slice(0, limit), nextOffset: items.length > limit ? offset + limit : null };
}
