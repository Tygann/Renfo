import { buildSupabaseAdminHeaders, buildSupabaseRpcUrl, buildSupabaseUserAuthHeaders, getSupabasePublicApiKey } from "../lib/supabase.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId = value => typeof value === "string" && uuid.test(value);
const MAX_JOBS = 8;
const PAGE_SIZE = 100;

async function rpc(env, name, payload, headers) {
  headers.set("Content-Type", "application/json");
  return fetch(buildSupabaseRpcUrl(env, name), { method: "POST", headers, body: JSON.stringify(payload) });
}

export async function deleteOwnAccount(env, accessToken) {
  const response = await rpc(env, "renfo_account_delete", {}, buildSupabaseUserAuthHeaders(getSupabasePublicApiKey(env), accessToken));
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("Account deletion not confirmed");
  const payload = await response.json();
  if (payload?.ok !== true || typeof payload.appleRevocationRequired !== "boolean") throw new Error("Account deletion not confirmed");
  return { appleRevocationRequired: payload.appleRevocationRequired };
}

async function adminRpc(env, name, payload) {
  const response = await rpc(env, name, payload, buildSupabaseAdminHeaders(env));
  if (!response.ok) throw new Error("Account cleanup unavailable");
  return response.json();
}

function validateJob(job, actor) {
  return job && validId(job.id) && validId(job.lease) && validId(job.actor) && validId(job.objectId)
    && (!actor || actor.toLowerCase() === job.actor.toLowerCase())
    && ["avatar", "create", "edit"].includes(job.kind)
    && (job.kind !== "avatar" || job.objectId.toLowerCase() === job.actor.toLowerCase());
}

async function cleanMedia(env, job) {
  const id = job.objectId.toLowerCase();
  if (job.kind === "avatar") {
    if (!env.FESTIVAL_ASSETS_PUBLIC?.delete) throw new Error("Account media storage unavailable");
    await env.FESTIVAL_ASSETS_PUBLIC.delete("profile-avatars/" + id + ".webp");
    return true;
  }

  const bucket = env.SUBMISSION_ASSETS_PRIVATE;
  if (!bucket?.list || !bucket?.delete) throw new Error("Account media storage unavailable");
  // Derive only the exact own submission prefix from a typed DB UUID.
  // Never accept keys or paths supplied by a user or trust an R2 listing
  // containing objects outside that prefix.
  const prefix = "submission-assets/" + job.kind + "/" + id + "/";
  const result = await bucket.list({ prefix, limit: PAGE_SIZE });
  if (!Array.isArray(result?.objects) || result.objects.length > PAGE_SIZE || typeof result.truncated !== "boolean") {
    throw new Error("Invalid media listing");
  }
  const keys = result.objects.map(o => o?.key);
  if (keys.some(key => typeof key !== "string" || !key.startsWith(prefix) || key.length <= prefix.length)) {
    throw new Error("Invalid media listing");
  }
  if (keys.length) await bucket.delete(keys);
  // After deleting the first page, the next bounded sweep begins at the
  // same prefix. No persisted cursor can skip entries during concurrent writes.
  return !result.truncated;
}

export async function runAccountMediaCleanup(env, actor = null) {
  if (actor !== null && !validId(actor)) throw new Error("Invalid cleanup scope");
  const jobs = await adminRpc(env, "renfo_account_cleanup_claim", { p_actor: actor, p_limit: MAX_JOBS });
  if (!Array.isArray(jobs) || jobs.length > MAX_JOBS || jobs.some(job => !validateJob(job, actor))) {
    throw new Error("Invalid account cleanup jobs");
  }
  let failed = false;
  for (const job of jobs) {
    let complete = false;
    try { complete = await cleanMedia(env, job); }
    catch { failed = true; }
    try {
      if (await adminRpc(env, "renfo_account_cleanup_finish", { p_id: job.id, p_lease: job.lease, p_complete: complete }) !== true) {
        failed = true;
      }
    } catch { failed = true; }
  }
  if (failed) throw new Error("Account media cleanup incomplete");
}

export async function accountMediaCleanupPending(env, actor) {
  if (!validId(actor)) throw new Error("Invalid cleanup scope");
  const pending = await adminRpc(env, "renfo_account_cleanup_pending", { p_actor: actor });
  if (typeof pending !== "boolean") throw new Error("Account cleanup unavailable");
  return pending;
}
