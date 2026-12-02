import { authService } from "../domain/auth.js";
import { scheduleRpc } from "../domain/festival-schedules.js";
import { startManualMonitorBatch } from "../domain/monitor-source-runner.js";
import { processDiscoveryJob, readDiscoveryJob } from "../domain/monitor-discovery-job.js";
import { readDiscoveryRuns } from "../domain/monitor-discovery-history.js";
import { readMonitorCheckHistory, readMonitorCheckDetails } from "../domain/monitor-check-history.js";
import { readRoutineMonitor, runRoutineMonitor } from "../domain/monitor-routine.js";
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
  const params = new URL(request.url).searchParams;
  const discoveryMode = params.get("mode") === "discovery";
  const historyMode = params.get("mode") === "history";
  const routineMode = params.get("mode") === "routine";
  if (request.method !== "POST" && !(request.method === "GET" && (discoveryMode || historyMode || routineMode)))
    return jsonResponse(405, { error: "method_not_allowed" }, headers);
  try {
    const auth = await authService.requireReviewer(request, env, headers);
    if (auth.errorResponse) return auth.errorResponse;
    if (historyMode) {
      if (request.method !== "GET") return jsonResponse(405, { error: "method_not_allowed" }, headers);
      const id = params.get("run");
      const offset = Number(params.get("offset") ?? 0);
      if (!Number.isSafeInteger(offset) || offset < 0 || (id && !isRunId(id)))
        return jsonResponse(400, { error: "invalid_monitor_run" }, headers);
      const result = id
        ? { jobs: await readMonitorCheckDetails(env, id, offset) }
        : await readMonitorCheckHistory(env, offset);
      return jsonResponse(200, result, headers);
    }
    if (routineMode) {
      if (!env.SUBMISSION_ASSETS_PRIVATE)
        return jsonResponse(503, { error: "monitor_run_unavailable" }, headers);
      if (request.method === "GET") return jsonResponse(200, { routine: await readRoutineMonitor(env) }, headers);
      const { id } = await request.json().catch(() => ({})) ?? {};
      if (typeof id !== "string" || !isRunId(id))
        return jsonResponse(400, { error: "invalid_monitor_run" }, headers);
      const work = runRoutineMonitor(env, callRenfo, ctx, id);
      ctx.waitUntil(work.catch(error => console.warn("Routine monitor dispatch interrupted", error.message)));
      return jsonResponse(202, { routine: await work }, headers);
    }
    if (discoveryMode) {
      if (request.method === "GET") {
        const bucket = env.SUBMISSION_ASSETS_PRIVATE;
        const [runs, job] = await Promise.all([readDiscoveryRuns(bucket), readDiscoveryJob(bucket)]);
        return jsonResponse(200, { runs, ...(job && { job }) }, headers);
      }
      if (!env.SUBMISSION_ASSETS_PRIVATE)
        return jsonResponse(503, { error: "monitor_run_unavailable" }, headers);
      const work = processDiscoveryJob(env, callRenfo, { start: true });
      ctx?.waitUntil(work);
      const discoveryRun = await work;
      return discoveryRun
        ? jsonResponse(200, { discovery: discoveryRun.discovery, discoveryRun }, headers)
        : jsonResponse(202, { discovery: { outcome: "discovery_pending" } }, headers);
    }
    const runId = params.get("batch");
    if (runId !== null && !isRunId(runId))
      return jsonResponse(400, { error: "invalid_monitor_run" }, headers);
    return jsonResponse(202, { batch: await startManualMonitorBatch(env, callRenfo, ctx, runId) }, headers);
  } catch {
    return jsonResponse(503, { error: "monitor_run_unavailable" }, headers);
  }
}

function isRunId(id) {
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
}
