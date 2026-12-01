import { authService } from "../domain/auth.js";
import { scheduleRpc } from "../domain/festival-schedules.js";
import { startManualMonitorBatch } from "../domain/monitor-source-runner.js";
import { runSavedDiscoveryCheck } from "../domain/monitor-discovery-runner.js";
import { jsonResponse } from "../lib/http.js";

export async function handleMonitorSchedule(request, env, corsHeaders) {
  const headers = new Headers(corsHeaders);
  headers.set("Cache-Control", "no-store");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (!["GET", "POST"].includes(request.method)) return jsonResponse(405, { error: "method_not_allowed" }, headers);
  try {
    const auth = await authService.requireReviewer(request, env, headers);
    if (auth.errorResponse) return auth.errorResponse;
    if (auth.reviewerProfile?.role !== "admin") return jsonResponse(403, { error: "admin_role_required" }, headers);
    if (request.method === "GET") {
      const schedule = await scheduleRpc(env, "read_festival_monitor_schedule", {});
      return jsonResponse(200, { schedule }, headers);
    }
    const body = await request.json().catch(() => null);
    if (typeof body?.enabled !== "boolean") return jsonResponse(400, { error: "invalid_schedule_setting" }, headers);
    const schedule = await scheduleRpc(env, "set_festival_monitor_schedule", { p_enabled: body.enabled, p_actor: auth.user.id });
    return jsonResponse(200, { schedule }, headers);
  } catch {
    return jsonResponse(503, { error: "monitor_schedule_unavailable" }, headers);
  }
}

export async function handleMonitorProgress(request, env, corsHeaders) {
  const headers = new Headers(corsHeaders);
  headers.set("Cache-Control", "no-store");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "GET") return jsonResponse(405, { error: "method_not_allowed" }, headers);
  try {
    const auth = await authService.requireReviewer(request, env, headers);
    if (auth.errorResponse) return auth.errorResponse;
    const run = await scheduleRpc(env, "read_festival_monitor_progress", {});
    return jsonResponse(200, { run }, headers);
  } catch {
    return jsonResponse(503, { error: "monitor_progress_unavailable" }, headers);
  }
}

export async function handleMonitorRun(request, env, corsHeaders, callRenfo, ctx) {
  const headers = new Headers(corsHeaders);
  headers.set("Cache-Control", "no-store");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return jsonResponse(405, { error: "method_not_allowed" }, headers);
  try {
    const auth = await authService.requireReviewer(request, env, headers);
    if (auth.errorResponse) return auth.errorResponse;
    const params = new URL(request.url).searchParams;
    if (params.get("mode") === "discovery")
      return jsonResponse(200, { discovery: await runSavedDiscoveryCheck(env, callRenfo) }, headers);
    const runId = params.get("batch");
    if (runId !== null && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(runId))
      return jsonResponse(400, { error: "invalid_monitor_run" }, headers);
    return jsonResponse(202, { batch: await startManualMonitorBatch(env, callRenfo, ctx, runId) }, headers);
  } catch {
    return jsonResponse(503, { error: "monitor_run_unavailable" }, headers);
  }
}
