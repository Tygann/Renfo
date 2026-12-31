import { requireAuthenticatedUser } from "../domain/auth.js";
import { accountMediaCleanupPending, deleteOwnAccount, runAccountMediaCleanup } from "../domain/account-deletion.js";
import { jsonResponse } from "../lib/http.js";

const CACHE = "private, no-store";
function result(status, body, cors, extra = {}) { return jsonResponse(status, body, cors, CACHE, extra); }

async function confirmedBody(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type") ?? "")) return false;
  const reader = request.body?.getReader();
  if (!reader) return false;
  let raw = "", length = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 128) { await reader.cancel(); return false; }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    const body = JSON.parse(raw);
    return !!body && !Array.isArray(body) && Object.keys(body).length === 1 && body.confirm === true;
  } catch { return false; }
}

export async function handleAccountDelete(request, env, cors) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "Cache-Control": CACHE, Allow: "POST, OPTIONS" } });
  if (request.method !== "POST") return result(405, { error: "method_not_allowed" }, cors, { Allow: "POST, OPTIONS" });
  try {
    const auth = await requireAuthenticatedUser(request, env, cors);
    if (auth.errorResponse || auth.user?.is_anonymous === true) return result(401, { error: "not_signed_in", message: "Sign in again before deleting your account." }, cors);
    if (!await confirmedBody(request)) return result(400, { error: "invalid_confirmation", message: "Confirm account deletion before continuing." }, cors);

    // The authenticated database RPC derives the actor from the JWT and
    // verifies the underlying session under lock. No service-key delete and
    // no legacy fallback if the new contract is unavailable.
    const deletion = await deleteOwnAccount(env, auth.accessToken);
    if (!deletion) return result(401, { error: "not_signed_in", message: "Sign in again before deleting your account." }, cors);

    // DB deletion is already committed. Media failures cannot make it appear
    // the account survived: the private durable queue remains for cron.
    let cleanupPending = true;
    try {
      await runAccountMediaCleanup(env, auth.user.id);
      cleanupPending = await accountMediaCleanupPending(env, auth.user.id);
    } catch { /* Retry is durable; do not log private object keys. */ }
    return result(200, { ok: true, cleanupPending, appleRevocationRequired: deletion.appleRevocationRequired }, cors);
  } catch {
    return result(503, { error: "deletion_unconfirmed", message: "Account deletion could not be confirmed. Check your account before trying again." }, cors);
  }
}
