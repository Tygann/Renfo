import { buildSupabaseAdminHeaders, buildSupabaseRpcUrl } from "../lib/supabase.js";
export async function runFriendCommand(env, actor, op, args, link = false) {
  const headers = buildSupabaseAdminHeaders(env);
  headers.set("Content-Type", "application/json");
  const response = await fetch(buildSupabaseRpcUrl(env, link ? "renfo_friend_link_command" : "renfo_friend_command"), {
    method: "POST", headers, body: JSON.stringify({ actor, op, args }),
  });
  if (!response.ok) throw new Error("Friends unavailable");
  return response.json();
}

export async function purgeFriendReceipts(env) {
  const headers = buildSupabaseAdminHeaders(env);
  headers.set("Content-Type", "application/json");
  const response = await fetch(buildSupabaseRpcUrl(env, "renfo_purge_friend_receipts"), { method: "POST", headers, body: "{}" });
  if (!response.ok) throw new Error("Friends cleanup unavailable");
}
