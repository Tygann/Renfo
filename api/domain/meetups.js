import { buildSupabaseAdminHeaders, buildSupabaseRpcUrl } from "../lib/supabase.js";
export async function meetupRpc(env, name, payload) {
  const headers=buildSupabaseAdminHeaders(env);headers.set("Content-Type","application/json");
  const response=await fetch(buildSupabaseRpcUrl(env,name),{method:"POST",headers,body:JSON.stringify(payload)});
  if(!response.ok) throw new Error("Meetups unavailable");
  return response.status===204 ? null : response.json();
}
export function purgeMeetups(env) { return meetupRpc(env,"renfo_purge_meetups",{}); }

export function purgePeople(env) { return meetupRpc(env,"renfo_purge_people",{}); }
