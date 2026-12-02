import { buildSupabaseAdminHeaders, buildSupabaseTableUrl } from "../lib/supabase.js";

async function readTable(env, table, params) {
  const url = buildSupabaseTableUrl(env, table);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, {
    headers: buildSupabaseAdminHeaders(env),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Festival check history unavailable");
  return response.json();
}

export async function readMonitorCheckHistory(env, offset) {
  const limit = 10;
  const rows = await readTable(env, "festival_monitor_runs", {
    select: "id,mode,started_at,finished_at",
    finished_at: "not.is.null",
    order: "started_at.desc,id.desc",
    offset: String(offset),
    limit: String(limit + 1),
  });
  return { runs: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null };
}

export function readMonitorCheckDetails(env, id, offset) {
  return readTable(env, "festival_monitor_jobs", {
    select: "festival_id,scope,status,result",
    run_id: `eq.${id}`,
    order: "festival_id,scope",
    offset: String(offset),
    limit: "25",
  });
}
