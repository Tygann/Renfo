import { jsonResponse } from "../lib/http.js";
import { authService } from "../domain/auth.js";
import { readMonitorAuditGaps, summarizeMonitorAudits } from "../domain/monitor-audit-history.js";

const JOURNAL_KEY = "ops/festival-monitor/journal-v1.json";
const MAX_BYTES = 32 * 1024 * 1024;

export async function handleMonitorAuditHistory(request, env, corsHeaders) {
  const headers = new Headers(corsHeaders);
  headers.set("Cache-Control", "no-store");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "GET") return jsonResponse(405, { error: "method_not_allowed" }, headers);
  try {
    const auth = await authService.requireReviewer(request, env, headers);
    if (auth.errorResponse) return auth.errorResponse;
    const run = new URL(request.url).searchParams.get("run");
    if (run !== null && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(run))
      return jsonResponse(400, { error: "invalid_monitor_run" }, headers);
    const object = await env.SUBMISSION_ASSETS_PRIVATE?.get(JOURNAL_KEY);
    if (!object) return jsonResponse(200, run ? { gaps: [] } : { audits: [] }, headers);
    const files = await object.json();
    if (!files || typeof files !== "object" || Array.isArray(files)) throw new Error("Invalid monitor journal");
    return jsonResponse(200, run ? { gaps: readMonitorAuditGaps(files, run) } :
      { audits: summarizeMonitorAudits(files) }, headers);
  } catch {
    return jsonResponse(503, { error: "monitor_audit_history_unavailable" }, headers);
  }
}

export async function isMonitorCredential(request, env) {
  const secret = env.RENFO_MONITOR_JOURNAL_SECRET;
  const token = request.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43,128})$/)?.[1];
  if (!token || typeof secret !== "string" || secret.length < 43) return false;
  const encoder = new TextEncoder();
  const [provided, expected] = await Promise.all([token, secret].map(value =>
    crypto.subtle.digest("SHA-256", encoder.encode(value))));
  const left = new Uint8Array(provided);
  const right = new Uint8Array(expected);
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index];
  return difference === 0;
}

export async function handleMonitorJournal(request, env, corsHeaders) {
  const headers = new Headers(corsHeaders);
  headers.set("Cache-Control", "no-store");
  const fail = (status, error) => jsonResponse(status, { error }, headers);
  const bucket = env.SUBMISSION_ASSETS_PRIVATE;
  if (!bucket || !env.RENFO_MONITOR_JOURNAL_SECRET) return fail(404, "not_found");
  if (!(await isMonitorCredential(request, env))) return fail(401, "invalid_monitor_credential");

  if (request.method === "GET") {
    const object = await bucket.get(JOURNAL_KEY);
    if (!object) return fail(404, "journal_not_initialized");
    headers.set("Content-Type", "application/json");
    headers.set("ETag", object.httpEtag);
    headers.set("X-Renfo-Journal-ETag", object.httpEtag);
    return new Response(object.body, { headers });
  }
  if (request.method !== "PUT") return fail(405, "method_not_allowed");

  const match = request.headers.get("If-Match");
  const missing = request.headers.get("If-None-Match");
  if (!(match && /^"[a-f0-9]{32}"$/i.test(match) && missing === null) && !(match === null && missing === "*"))
    return fail(428, "journal_precondition_required");
  const length = Number(request.headers.get("Content-Length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > MAX_BYTES || !request.body)
    return fail(413, "invalid_journal_size");

  const condition = new Headers(match ? { "If-Match": match } : { "If-None-Match": "*" });
  const object = await bucket.put(JOURNAL_KEY, request.body, { onlyIf: condition });
  if (!object) return fail(412, "journal_changed");
  headers.set("ETag", object.httpEtag);
  headers.set("X-Renfo-Journal-ETag", object.httpEtag);
  return new Response(null, { status: 204, headers });
}
