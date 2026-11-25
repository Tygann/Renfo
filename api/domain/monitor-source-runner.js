import { scheduleRpc } from "./festival-schedules.js";

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_SOURCES_PER_JOB = 3;
const SCOPES = new Set(["schedule", "details", "assets"]);
const RETRYABLE = new Set([408, 425, 429]);

function sourceKey(source) {
  return `${source.festivalId}:${source.scope}`;
}

function loadSources(config) {
  const sources = JSON.parse(config ?? "[]");
  if (!Array.isArray(sources)) throw new Error("Monitor source configuration must be an array.");
  const keys = new Set();
  return sources.map(source => {
    const url = new URL(source.url);
    const key = `${sourceKey(source)}:${url.href}`;
    if (!Number.isSafeInteger(source.festivalId) || source.festivalId <= 0 || !SCOPES.has(source.scope) ||
      url.protocol !== "https:" || url.port || url.username || url.password || url.hash || keys.has(key) ||
      !Number.isSafeInteger(source.intervalHours) || source.intervalHours < 1) {
      throw new Error("Invalid or duplicate monitor source configuration.");
    }
    keys.add(key);
    return { ...source, url: url.href };
  });
}

function groupSources(sources) {
  const groups = new Map();
  for (const source of sources) {
    const key = sourceKey(source);
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    if (group.length >= MAX_SOURCES_PER_JOB) throw new Error("Too many sources for one monitor job.");
    group.push(source);
  }
  return groups;
}

async function fingerprint(response) {
  if (!response.body) return null;
  if (typeof crypto.DigestStream === "function") {
    let size = 0;
    const limit = new TransformStream({ transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > MAX_BYTES) controller.error(new RangeError("Source exceeds byte limit."));
      else controller.enqueue(chunk);
    } });
    const digest = new crypto.DigestStream("SHA-256");
    try {
      const [hash] = await Promise.all([digest.digest, response.body.pipeThrough(limit).pipeTo(digest)]);
      return size ? new Uint8Array(hash).toHex() : null;
    } catch (error) {
      if (size > MAX_BYTES) return null;
      throw error;
    }
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  if (!size) return null;
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function inspectMonitorSource(source, baseline, fetcher = fetch) {
  const headers = new Headers();
  if (baseline?.url === source.url && baseline.etag) headers.set("If-None-Match", baseline.etag);
  if (baseline?.url === source.url && baseline.lastModified) headers.set("If-Modified-Since", baseline.lastModified);
  let response;
  try {
    response = await fetcher(source.url, { headers, redirect: "manual", signal: AbortSignal.timeout(15000) });
  } catch {
    return { outcome: "source_network_error", retryable: true };
  }
  if (response.status === 304 && baseline?.url === source.url) return { outcome: "source_unchanged", snapshot: baseline };
  if (!response.ok) return { outcome: "source_http_error", httpStatus: response.status, retryable: RETRYABLE.has(response.status) || response.status >= 500 };
  const contentType = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() ?? "";
  const allowed = source.scope === "assets" ? /^(image\/(png|jpeg|webp|gif|avif|svg\+xml)|application\/pdf)$/.test(contentType) :
    /^(text\/(html|plain|calendar)|application\/(json|xhtml\+xml))$/.test(contentType);
  if (!allowed) return { outcome: "source_format_unsupported" };
  let hash;
  try {
    hash = await fingerprint(response);
  } catch {
    return { outcome: "source_read_error", retryable: true };
  }
  if (!hash) return { outcome: "source_empty_or_too_large" };
  const comparable = baseline?.url === source.url;
  return {
    outcome: !comparable ? "source_baseline_captured" : hash === baseline.hash ? "source_unchanged" : "source_changed",
    snapshot: { url: source.url, hash, contentType, etag: response.headers.get("ETag"), lastModified: response.headers.get("Last-Modified") },
  };
}

export async function runScheduledSourceChecks(env) {
  if (env.RENFO_SOURCE_MONITOR_ENABLED !== "true") return;
  const sources = loadSources(env.RENFO_MONITOR_SOURCES);
  if (!sources.length) return;
  const groups = groupSources(sources);
  const progress = await scheduleRpc(env, "read_festival_monitor_progress", {});
  const previous = await scheduleRpc(env, "read_festival_monitor_source_state", {});
  const priorBySource = new Map(previous.map(row => [sourceKey({ festivalId: row.festival_id, scope: row.scope }), row]));
  let runId = progress && !progress.finishedAt ? progress.id : null;
  if (!runId) {
    const due = [];
    for (const group of groups.values()) {
      const [source] = group;
      const saved = priorBySource.get(sourceKey(source));
      const urls = saved?.source_urls ?? [];
      if (!saved || urls.length !== group.length || group.some(item => !urls.includes(item.url)) ||
        Date.now() - Date.parse(saved.checked_at) >= Math.min(...group.map(item => item.intervalHours)) * 3600000)
        due.push({ festival_id: source.festivalId, scope: source.scope });
    }
    if (!due.length) return;
    runId = await scheduleRpc(env, "start_festival_monitor_run", { p_mode: "due", p_jobs: due });
  }
  // Give each job and retry its own bounded invocation.
  const [job] = await scheduleRpc(env, "claim_festival_monitor_job", { p_run: runId });
  if (!job) return;
  const key = sourceKey({ festivalId: job.festival_id, scope: job.scope });
  const group = groups.get(key) ?? [];
  const snapshots = priorBySource.get(key)?.snapshots ?? [];
  const findings = await Promise.all(group.map(async source => {
    const baseline = snapshots.find(item => item.url === source.url);
    const { snapshot, ...finding } = await inspectMonitorSource(source, baseline);
    return { ...finding, sourceUrl: source.url, previousHash: baseline?.hash ?? null,
      currentHash: snapshot?.hash ?? null, snapshot: snapshot ?? baseline ?? null };
  }));
  const status = findings.some(result => result.retryable) && job.attempts < 3 ? "queued" :
    findings.length && findings.every(result => result.currentHash) ? "complete" : "blocked";
  await scheduleRpc(env, "finish_festival_monitor_job", {
    p_run: runId, p_festival: job.festival_id, p_scope: job.scope, p_lease: job.lease_token,
    p_status: status, p_result: { findings: findings.length ? findings.map(({ snapshot: _snapshot, ...finding }) => finding) : [{ outcome: "source_not_configured" }],
      sourceUrls: group.map(source => source.url), snapshots: findings.map(finding => finding.snapshot).filter(Boolean) },
  });
}
