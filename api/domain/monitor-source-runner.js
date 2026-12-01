import { scheduleRpc } from "./festival-schedules.js";
import bundledSources from "./monitor-sources.json" with { type: "json" };
import { proposeMonitorSchedule } from "./monitor-schedule-proposals.js";
import { proposeMonitorDetails } from "./monitor-detail-proposals.js";

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_SOURCES_PER_JOB = 3;
const SCOPES = new Set(["schedule", "details", "assets"]);
const RETRYABLE = new Set([408, 425, 429]);
const assetFields = { logo: "logoKey", map: "mapKey", camp: "campKey" };
const uploadFormats = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

function sourceKey(source) {
  return `${source.festivalId}:${source.scope}`;
}

function loadSources(config) {
  const sources = config === "bundled" ? bundledSources : JSON.parse(config ?? "[]");
  if (!Array.isArray(sources)) throw new Error("Monitor source configuration must be an array.");
  const keys = new Set();
  return sources.map(source => {
    const url = new URL(source.url);
    const key = `${sourceKey(source)}:${url.href}`;
    if (!Number.isSafeInteger(source.festivalId) || source.festivalId <= 0 || !SCOPES.has(source.scope) ||
      url.protocol !== "https:" || url.port || url.username || url.password || url.hash || keys.has(key) ||
      (source.assetType != null && (source.scope !== "assets" || !Object.hasOwn(assetFields, source.assetType))) ||
      !Number.isSafeInteger(source.intervalHours) || source.intervalHours < 1) {
      throw new Error("Invalid or duplicate monitor source configuration.");
    }
    keys.add(key);
    return { ...source, url: url.href };
  });
}

let bundledConfiguration;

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

async function fingerprint(response, maxBytes = MAX_BYTES) {
  if (!response.body) return null;
  if (typeof crypto.DigestStream === "function") {
    let size = 0;
    const limit = new TransformStream({ transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > maxBytes) controller.error(new RangeError("Source exceeds byte limit."));
      else controller.enqueue(chunk);
    } });
    const digest = new crypto.DigestStream("SHA-256");
    try {
      const [hash] = await Promise.all([digest.digest, response.body.pipeThrough(limit).pipeTo(digest)]);
      return size ? new Uint8Array(hash).toHex() : null;
    } catch (error) {
      if (size > maxBytes) return null;
      throw error;
    }
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > maxBytes) return null;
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

export async function inspectMonitorSource(source, baseline, fetcher = fetch, maxBytes = MAX_BYTES) {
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
    hash = await fingerprint(response, maxBytes);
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

export async function comparePublishedAsset(source, snapshot, callRenfo, fetcher = fetch) {
  if (!source.assetType || !callRenfo) return null;
  const catalog = await callRenfo("/api/festivals");
  if (!catalog.ok || catalog.headers.get("X-Renfo-Data-State") === "stale")
    throw new Error("Current Renfo catalog unavailable.");
  const festival = (await catalog.json()).find(item => item.id === source.festivalId);
  if (!festival) return { outcome: "asset_festival_missing" };
  const key = festival[assetFields[source.assetType]];
  if (!key) return { outcome: "asset_missing_needs_review", assetType: source.assetType };
  const currentUrl = new URL("https://assets.renfo.app/");
  currentUrl.pathname = key.split("/").map(encodeURIComponent).join("/");
  const { snapshot: current } = await inspectMonitorSource(
    { scope: "assets", url: currentUrl.href }, null, fetcher, 16 * 1024 * 1024,
  );
  return {
    outcome: current?.hash === snapshot.hash ? "asset_matches_catalog" :
      current ? "asset_difference_needs_review" : "current_asset_unavailable",
    assetType: source.assetType,
    publishedUrl: currentUrl.href,
    publishedHash: current?.hash ?? null,
  };
}

export async function proposeVerifiedAsset(source, snapshot, comparison, callRenfo, fetcher = fetch) {
  const rights = source.replacementEvidence;
  if (!rights || !["asset_difference_needs_review", "asset_missing_needs_review"].includes(comparison?.outcome))
    return comparison;
  const format = uploadFormats[snapshot.contentType];
  // Configuration records reviewer-verified artwork and the exact published
  // file (or its absence). New artwork and edits made since review need fresh evidence.
  if (!format || rights.candidateHash !== snapshot.hash ||
      rights.publishedHash !== (comparison.publishedHash ?? null)) return comparison;
  const permissionUrl = new URL(rights.permissionUrl);
  if (permissionUrl.protocol !== "https:" || permissionUrl.username || permissionUrl.password ||
      !rights.permissionClaim?.trim() || !rights.organizerClaim?.trim()) return comparison;
  const permission = await fetcher(permissionUrl, { redirect: "manual", signal: AbortSignal.timeout(12000) });
  if (!permission.ok || await fingerprint(permission) !== rights.permissionPageHash) return comparison;

  const response = await fetcher(source.url, { redirect: "manual", signal: AbortSignal.timeout(12000) });
  if (!response.ok || !response.body || response.headers.get("Content-Type")?.split(";")[0] !== snapshot.contentType)
    return comparison;
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    if (length > MAX_BYTES) return comparison;
    chunks.push(chunk);
  }
  const file = new Blob(chunks, { type: snapshot.contentType });
  if (await fingerprint(new Response(file)) !== snapshot.hash) return comparison;
  const notes = `Asset replacement evidence: ${source.url}\n${rights.organizerClaim}\nReplacement ${source.assetType} SHA-256 ${snapshot.hash}\nReuse evidence: ${permissionUrl.href}\n${rights.permissionClaim}`;
  if (notes.length > 2000) return comparison;

  const input = new TextEncoder().encode(`renfo-asset:${source.festivalId}:${source.assetType}:${snapshot.hash}:${rights.publishedHash}`);
  const hex = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", input)), byte => byte.toString(16).padStart(2, "0")).join("");
  const key = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  const history = await callRenfo(`/api/festival-edits?festivalId=${source.festivalId}&limit=100`);
  if (!history.ok) throw new Error("Asset proposal history unavailable.");
  const edits = await history.json();
  if (!Array.isArray(edits) || edits.length >= 100 || edits.some(edit => edit.id !== key &&
      ["pending", "rejected"].includes(edit.status) && edit.submissionNotes?.includes(`Replacement ${source.assetType} SHA-256`)))
    return comparison;
  const proposal = await callRenfo("/api/festival-edits", { key, proposal: {
    festivalId: source.festivalId, proposedChanges: {}, hasAssetUploads: true, submissionNotes: notes,
  } });
  if (!proposal.ok) throw new Error("Asset proposal could not be recorded.");
  const saved = await proposal.json();
  if (saved.status === "rejected") return comparison;
  if (saved.status !== "pending" || saved.id !== key) throw new Error("Asset proposal is no longer pending.");
  const form = new FormData();
  form.set("assetType", source.assetType);
  form.set("file", file, `${source.assetType}.${format}`);
  const uploaded = await callRenfo(`/api/festival-edits/${key}/assets`, { key, form });
  if (!uploaded.ok) throw new Error("Asset proposal file could not be attached.");
  return { ...comparison, outcome: "asset_proposal_recorded", proposalId: key };
}

function monitorConfiguration(env) {
  const sourceConfig = env.RENFO_MONITOR_SOURCES;
  let configuration = sourceConfig === "bundled" ? bundledConfiguration : null;
  if (!configuration) {
    const groups = groupSources(loadSources(sourceConfig));
    const config = Array.from(groups.values(), group => ({
      festival_id: group[0].festivalId, scope: group[0].scope,
      urls: group.map(source => source.url),
      interval_hours: Math.min(...group.map(source => source.intervalHours)),
    }));
    configuration = { groups, config };
    if (sourceConfig === "bundled") bundledConfiguration = configuration;
  }
  return configuration;
}

export async function runScheduledSourceChecks(env, submit, scheduledTime) {
  const { groups, config } = monitorConfiguration(env);
  if (!config.length) return;
  const first = await scheduleRpc(env, "claim_scheduled_festival_monitor_job", {
    p_sources: config, p_tick: new Date(scheduledTime).toISOString(),
  });
  if (first) await processMonitorBatch(env, submit, groups, config, first, {
    maxJobs: 20, timeBudgetMs: 45000,
  });
}

async function processMonitorBatch(env, submit, groups, config, first, limits = {}) {
  const { maxJobs = 6, timeBudgetMs = 12000 } = limits;
  const deadline = Date.now() + timeBudgetMs;
  let job = first;
  for (let processed = 0; job; processed++) {
    await finishSourceCheck(env, submit, groups, job);
    if (processed + 1 >= maxJobs || Date.now() >= deadline) break;
    job = await scheduleRpc(env, "claim_manual_festival_monitor_job", { p_sources: config, p_run: first.run_id });
  }
}

export async function startManualMonitorBatch(env, submit, ctx, runId = null) {
  const { groups, config } = monitorConfiguration(env);
  if (!config.length) return null;
  const claim = runId => scheduleRpc(env, "claim_manual_festival_monitor_job", { p_sources: config, p_run: runId });
  const first = await claim(runId);
  if (!first) {
    const active = await scheduleRpc(env, "read_festival_monitor_progress", {});
    return active && !active.finishedAt && (!runId || runId === active.id) ? { id: active.id } : null;
  }
  ctx.waitUntil(processMonitorBatch(env, submit, groups, config, first)
    .catch(error => console.warn("Renfo manual batch paused", { runId: first.run_id, message: error.message })));
  return { id: first.run_id };
}

async function finishSourceCheck(env, submit, groups, job) {
  const key = sourceKey({ festivalId: job.festival_id, scope: job.scope });
  const group = groups.get(key) ?? [];
  const snapshots = job.snapshots;
  let catalogRequest;
  const readCatalog = submit ? () => {
    catalogRequest ??= submit("/api/festivals");
    return catalogRequest.then(response => response.clone());
  } : null;
  const findings = await Promise.all(group.map(async source => {
    const baseline = snapshots.find(item => item.url === source.url);
    const { snapshot, ...finding } = await inspectMonitorSource(source, baseline);
    let proposal;
    if (snapshot) {
      try {
        if (source.scope === "assets") {
          const comparison = await comparePublishedAsset(source, snapshot, readCatalog);
          proposal = await proposeVerifiedAsset(source, snapshot, comparison, submit);
        } else {
          proposal = source.scope === "details" ? await proposeMonitorDetails(source, submit) :
            await proposeMonitorSchedule(env, source, submit);
        }
      } catch (error) {
        console.warn("Renfo monitor proposal failed", { festivalId: source.festivalId, message: error.message });
        finding.retryable = true;
        proposal = { outcome: `${source.scope}_proposal_unavailable` };
      }
    }
    return { ...finding, ...(proposal ? { proposal } : {}), sourceUrl: source.url, previousHash: baseline?.hash ?? null,
      currentHash: snapshot?.hash ?? null, snapshot: snapshot ?? baseline ?? null };
  }));
  const status = findings.some(result => result.retryable) && job.attempts < 3 ? "queued" :
    findings.length && findings.every(result => result.currentHash && !result.retryable) ? "complete" : "blocked";
  const saved = await scheduleRpc(env, "finish_festival_monitor_job", {
    p_run: job.run_id, p_festival: job.festival_id, p_scope: job.scope, p_lease: job.lease_token,
    p_status: status, p_result: { findings: findings.length ? findings.map(({ snapshot: _snapshot, ...finding }) => finding) : [{ outcome: "source_not_configured" }],
      sourceUrls: group.map(source => source.url), snapshots: findings.map(finding => finding.snapshot).filter(Boolean) },
  });
  if (!saved) throw new Error("Monitor lease expired before recording the result.");
  return { festivalId: job.festival_id, scope: job.scope, status,
    ...(job.scope === "assets" && findings.some(finding => finding.proposal) ?
      { assets: findings.flatMap(finding => finding.proposal ? [finding.proposal] : []) } : {}) };
}
