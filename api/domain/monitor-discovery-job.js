import { saveDiscoveryRun } from "./monitor-discovery-history.js";
import { runSavedDiscoveryCheck } from "./monitor-discovery-runner.js";

const KEY = "ops/festival-monitor/discovery-job.json";
const LEASE_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 3;

async function read(bucket) {
  const object = await bucket.get(KEY);
  return object ? { job: await object.json(), etag: object.httpEtag } : {};
}

export async function readDiscoveryJob(bucket) {
  if (!bucket) return null;
  const { job } = await read(bucket);
  if (!job || job.status === "complete") return null;
  return { id: job.id, status: job.status, startedAt: job.startedAt, readyAt: new Date(job.readyAt).toISOString() };
}

function write(bucket, job, etag) {
  const onlyIf = new Headers(etag ? { "If-Match": etag } : { "If-None-Match": "*" });
  return bucket.put(KEY, JSON.stringify(job), { onlyIf });
}

export async function processDiscoveryJob(env, callRenfo, { start = false, now = Date.now(), id } = {}) {
  const bucket = env.SUBMISSION_ASSETS_PRIVATE;
  if (!bucket) return null;
  const { job, etag } = await read(bucket);
  const active = job && job.status !== "complete";
  if (id && job?.id === id && !active && job.result)
    return { id, startedAt: job.startedAt, ...job.result };
  if (!active && !start) return null;
  if (active && job.readyAt > now) return null;

  const claim = {
    id: active ? job.id : (id ?? crypto.randomUUID()),
    startedAt: active ? job.startedAt : new Date(now).toISOString(),
    attempts: active ? job.attempts + 1 : 1,
    status: "running",
    readyAt: now + LEASE_MS,
  };
  const lease = await write(bucket, claim, etag);
  if (!lease) return null;

  let discovery = active ? job.result?.discovery : null;
  let finishedAt = active ? job.result?.finishedAt : null;
  if (!discovery) {
    try {
      if (claim.attempts > MAX_ATTEMPTS) throw new Error("Discovery attempts exhausted");
      discovery = await runSavedDiscoveryCheck(env, callRenfo);
    } catch (error) {
      console.warn("Festival discovery attempt failed", { attempt: claim.attempts, message: error.message });
    }
    if ((!discovery || discovery.directoryUnavailable) && claim.attempts < MAX_ATTEMPTS) {
      await write(bucket, { ...claim, status: "retry" }, lease.httpEtag);
      return null;
    }
    discovery ??= { outcome: "discovery_unavailable" };
    finishedAt = new Date().toISOString();
  }

  // Checkpoint the result before writing history so a storage retry keeps the same record.
  const checkpoint = { ...claim, result: { discovery, finishedAt } };
  const saved = await write(bucket, checkpoint, lease.httpEtag);
  if (!saved) return null;
  const run = await saveDiscoveryRun(bucket, discovery, claim.startedAt, { id: claim.id, finishedAt });
  await write(bucket, { ...checkpoint, status: "complete" }, saved.httpEtag);
  return run;
}
