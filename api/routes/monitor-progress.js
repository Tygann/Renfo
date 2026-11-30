import { authService } from "../domain/auth.js";
import { scheduleRpc } from "../domain/festival-schedules.js";
import { runSourceCheck } from "../domain/monitor-source-runner.js";
import { runDiscoveryCheck } from "../domain/monitor-discovery-runner.js";
import { jsonResponse } from "../lib/http.js";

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

export async function handleMonitorRun(request, env, corsHeaders, callRenfo) {
  const headers = new Headers(corsHeaders);
  headers.set("Cache-Control", "no-store");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return jsonResponse(405, { error: "method_not_allowed" }, headers);
  try {
    const auth = await authService.requireReviewer(request, env, headers);
    if (auth.errorResponse) return auth.errorResponse;
    if (new URL(request.url).searchParams.get("mode") === "discovery")
      return jsonResponse(200, { discovery: await runDiscoveryCheck(callRenfo) }, headers);
    return jsonResponse(200, { check: await runSourceCheck(env, callRenfo) }, headers);
  } catch {
    return jsonResponse(503, { error: "monitor_run_unavailable" }, headers);
  }
}
