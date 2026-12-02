import { expect, test, vi } from "vitest";
import { processDiscoveryJob, readDiscoveryJob } from "../../domain/monitor-discovery-job.js";
import { readDiscoveryRuns } from "../../domain/monitor-discovery-history.js";
import { runSavedDiscoveryCheck } from "../../domain/monitor-discovery-runner.js";

vi.mock("../../domain/monitor-discovery-runner.js", () => ({ runSavedDiscoveryCheck: vi.fn() }));

function createBucket() {
  const objects = new Map();
  let version = 0;
  return {
    get: async key => objects.get(key) ?? null,
    list: async ({ prefix }) => ({ objects: [...objects.keys()].filter(key => key.startsWith(prefix)).map(key => ({ key })) }),
    put: vi.fn(async (key, value, { onlyIf }) => {
      const current = objects.get(key);
      if (onlyIf?.get("If-None-Match") === "*" && current) return null;
      if (onlyIf?.has("If-Match") && current?.httpEtag !== onlyIf.get("If-Match")) return null;
      const object = { httpEtag: `"${++version}"`, json: async () => JSON.parse(value) };
      objects.set(key, object);
      return object;
    }),
  };
}

test("only one discovery runs at a time and a later tick recovers saved work", async () => {
  const bucket = createBucket();
  const env = { SUBMISSION_ASSETS_PRIVATE: bucket };
  const now = Date.now();
  runSavedDiscoveryCheck.mockResolvedValueOnce({ directoryUnavailable: true });
  const start = () => processDiscoveryJob(env, null, { start: true, now });
  expect(await Promise.all([start(), start()])).toEqual([null, null]);
  expect(runSavedDiscoveryCheck).toHaveBeenCalledTimes(1);
  expect((await readDiscoveryJob(bucket)).status).toBe("retry");
  expect(await processDiscoveryJob(env, null, { now })).toBeNull();

  runSavedDiscoveryCheck.mockResolvedValueOnce({ outcome: "prior_proposal" });
  const run = await processDiscoveryJob(env, null, { now: now + 3600000 });
  expect(run.startedAt).toBe(new Date(now).toISOString());
  expect(run.discovery.outcome).toBe("prior_proposal");
  expect(await readDiscoveryRuns(bucket)).toEqual([run]);
  expect(await readDiscoveryJob(bucket)).toBeNull();
  expect(await processDiscoveryJob(env, null, { now: now + 7200000 })).toBeNull();
});
