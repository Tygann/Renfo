import { startManualMonitorBatch } from "./monitor-source-runner.js";
import { processDiscoveryJob, readDiscoveryJob } from "./monitor-discovery-job.js";

const KEY = "ops/festival-monitor/routine.json";
const LEASE = 5 * 60 * 1000;

async function read(bucket) {
  const object = await bucket.get(KEY);
  return object ? { state: await object.json(), tag: object.httpEtag } : {};
}

function write(bucket, state, tag) {
  return bucket.put(KEY, JSON.stringify(state), {
    onlyIf: new Headers(tag ? { "If-Match": tag } : { "If-None-Match": "*" }),
  });
}

export async function readRoutineMonitor(env) {
  return (await read(env.SUBMISSION_ASSETS_PRIVATE)).state ?? null;
}

export async function runRoutineMonitor(env, callRenfo, ctx, requestId) {
  const bucket = env.SUBMISSION_ASSETS_PRIVATE;
  if (!bucket) return null;
  const { state, tag } = await read(bucket);
  const now = Date.now();
  const dispatching = state && !state.dispatchedAt;
  if (dispatching && state.leaseUntil > now) return state;
  if (!dispatching && (!requestId || requestId === state?.id || now - Date.parse(state?.dispatchedAt) < LEASE))
    return state ?? null;

  const claim = dispatching ? { ...state } : {
    id: requestId,
    startedAt: new Date(now).toISOString(),
    attempts: 0,
  };
  claim.leaseUntil = now + LEASE;
  claim.attempts++;
  const lease = await write(bucket, claim, tag);
  if (!lease) return readRoutineMonitor(env);

  const [checks, discovery] = await Promise.allSettled([
    claim.checks ?? startManualMonitorBatch(env, callRenfo, ctx).then(batch =>
      batch ? { batchId: batch.id } : { noDueChecks: true }),
    claim.discovery ?? processDiscoveryJob(env, callRenfo, { start: true, id: claim.id }).then(async run => {
      if (run) return { runId: run.id };
      const active = await readDiscoveryJob(bucket);
      if (active) return { runId: active.id };
      throw new Error("Discovery dispatch unconfirmed");
    }),
  ]);
  if (checks.status === "fulfilled") claim.checks = checks.value;
  if (discovery.status === "fulfilled") claim.discovery = discovery.value;
  if (claim.attempts >= 3) {
    claim.checks ??= { unavailable: true };
    claim.discovery ??= { unavailable: true };
  }
  if (claim.checks && claim.discovery) claim.dispatchedAt = new Date().toISOString();
  await write(bucket, claim, lease.httpEtag);
  return claim;
}
