import { jsonResponse } from "../lib/http.js";
import { buildSupabaseAuthUserUrl, buildSupabaseProfileByIdUrl, buildSupabaseUserAuthHeaders,
  fetchSupabaseSingle, getSupabasePublicApiKey } from "../lib/supabase.js";
import { isMonitorCredential } from "./monitor-journal.js";

const BOT_ID = "d1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d";
const EDITS = "/api/festival-edits";
const CHECKS = "/api/v1/monitoring/checks";
const SCHEDULES = "/api/v1/schedule-submissions";
const READ = new Set([EDITS, CHECKS, SCHEDULES, "/api/v1/monitoring/state", "/api/festivals"]);
const WRITE = new Set([EDITS, CHECKS, SCHEDULES]);
let cachedSession;

async function botSession(env) {
  const userUrl = new URL(buildSupabaseAuthUserUrl(env));
  const password = env.RENFO_MONITOR_BOT_PASSWORD;
  const publicKey = getSupabasePublicApiKey(env);
  if (cachedSession?.origin === userUrl.origin && cachedSession.password === password &&
      cachedSession.publicKey === publicKey && cachedSession.expiresAt > Date.now()) return cachedSession.session;

  if (!publicKey) throw new Error("missing_public_key");
  const tokenUrl = new URL("./token?grant_type=password", userUrl).href;
  const response = await fetch(tokenUrl, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { apikey: publicKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "support@renfo.app", password }),
  });
  if (!response.ok) {
    console.warn("Renfo Bot token request rejected", { status: response.status });
    return null;
  }
  const { user, access_token: accessToken, expires_in: expiresIn } = await response.json();
  if (user?.id !== BOT_ID || typeof accessToken !== "string" || !accessToken) return null;
  const session = { accessToken };
  cachedSession = { origin: userUrl.origin, password, publicKey, session,
    expiresAt: Date.now() + Math.max(0, Math.min(300, Number(expiresIn) - 60)) * 1000 };
  return session;
}

export async function forwardMonitorRequest(request, env, corsHeaders, route) {
  const fail = (status, error) => jsonResponse(status, { error }, corsHeaders);
  if (!(await isMonitorCredential(request, env))) return fail(401, "invalid_monitor_credential");
  if (!env.RENFO_MONITOR_BOT_PASSWORD) return fail(503, "monitor_bot_password_missing");

  const url = new URL(request.url);
  url.pathname = url.pathname.slice("/api/monitor-bot".length);
  const allowed = request.method === "GET" ? READ.has(url.pathname) ||
    /^\/api\/v1\/(?:festivals\/[1-9]\d*\/seasons|seasons\/[a-f0-9-]{36}(?:\/dates)?)$/i.test(url.pathname) :
    request.method === "POST" && WRITE.has(url.pathname);
  if (!allowed) return fail(404, "not_found");
  if (request.method === "POST" && !request.headers.get("Idempotency-Key"))
    return fail(400, "missing_idempotency_key");

  let session;
  let step = "password_grant";
  try {
    session = await botSession(env);
    if (!session) return fail(503, "monitor_bot_sign_in_rejected");
    step = "profile";
    const profile = await fetchSupabaseSingle(buildSupabaseProfileByIdUrl(env, BOT_ID), {
      headers: buildSupabaseUserAuthHeaders(getSupabasePublicApiKey(env), session.accessToken),
      signal: AbortSignal.timeout(10000),
    });
    if (profile?.role !== "user") {
      console.warn("Renfo Bot profile verification failed");
      return fail(503, "monitor_bot_role_unverified");
    }
  } catch {
    console.warn("Renfo Bot authentication request failed", { step });
    return fail(503, step === "profile" ? "monitor_bot_profile_unavailable" : "monitor_bot_sign_in_unavailable");
  }

  const forwarded = new Request(url, request);
  forwarded.headers.set("Authorization", `Bearer ${session.accessToken}`);
  const response = await route(forwarded, url);
  if (response.status === 401 && cachedSession?.session === session) cachedSession = undefined;
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, { status: response.status, headers });
}
