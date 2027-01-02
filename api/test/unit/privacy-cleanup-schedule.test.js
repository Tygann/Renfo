import { afterEach, expect, test, vi } from "vitest";
import worker from "../../worker.js";

const monitoring = vi.hoisted(() => ({
  sources: vi.fn(async () => {}),
  discovery: vi.fn(async () => {}),
  routine: vi.fn(async () => {}),
}));
vi.mock("../../domain/monitor-source-runner.js", () => ({ runScheduledSourceChecks: monitoring.sources }));
vi.mock("../../domain/monitor-discovery-job.js", () => ({ processDiscoveryJob: monitoring.discovery }));
vi.mock("../../domain/monitor-routine.js", () => ({ runRoutineMonitor: monitoring.routine }));

const scheduledTime = Date.UTC(2026, 11, 28, 19);
const jobs = {
  parties: "renfo_purge_meetups",
  people: "renfo_purge_people",
  friend_receipts: "renfo_purge_friend_receipts",
  attendance: "renfo_purge_attendance",
  guild_photos: "renfo_guild_photo_cleanup",
  messages: "renfo_purge_messages",
  notifications: "renfo_purge_notifications",
};
const failureDetail = "never-return-this-upstream-secret-or-coordinate";
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function tick({ failedJob = null, failMarker = false, missingKV = false } = {}) {
  const fetcher = vi.fn(async (url) => {
    const rpc = Object.values(jobs).find((name) => String(url).endsWith("/rpc/" + name));
    if (!rpc) throw new Error("unexpected fixture network");
    if (rpc === jobs[failedJob]) return new Response(failureDetail, { status: 503 });
    if (rpc === jobs.guild_photos) return new Response(JSON.stringify({tokens:[]}));
    return new Response(null, { status: 204 });
  });
  // No live requests, including when the feature maintenance switch is off.
  vi.stubGlobal("fetch", fetcher);
  const put = vi.fn(async () => { if (failMarker) throw new Error(failureDetail); });
  const env = {
    SUPABASE_URL: "https://example.invalid",
    SUPABASE_API_KEY: "fixture-public",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-server",
    RENFO_FRIENDS_ENABLED: "false",
    SUBMISSION_ASSETS_PRIVATE:{get:vi.fn(),put:vi.fn(),head:vi.fn(),delete:vi.fn()},
    ...(missingKV ? {} : { FESTIVAL_SNAPSHOT_KV: { put } }),
  };
  const pending = [];
  const ctx = { waitUntil(promise) { pending.push(promise); } };
  await worker.scheduled({ scheduledTime }, env, ctx);
  const results = await Promise.allSettled(pending);
  expect(fetcher.mock.calls.map(([url]) => String(url).split("/rpc/").at(-1)).sort())
    .toEqual(Object.values(jobs).sort());
  expect(monitoring.sources).toHaveBeenCalledTimes(1);
  expect(monitoring.discovery).toHaveBeenCalledTimes(1);
  expect(monitoring.routine).toHaveBeenCalledTimes(1);
  return { put, env, ctx, results };
}

test("actual scheduled handler records only fixed successful purge outcomes in a bounded private marker", async () => {
  const { put, results } = await tick();
  expect(results.every((result) => result.status === "fulfilled")).toBe(true);
  expect(put).toHaveBeenCalledTimes(1);
  const [key, body, options] = put.mock.calls[0];
  expect(key).toBe("privacy-cleanup:v1:" + scheduledTime);
  expect(options).toEqual({ expirationTtl: 48 * 60 * 60 });
  const marker = JSON.parse(body);
  expect(marker).toEqual({
    scheduledAt: new Date(scheduledTime).toISOString(),
    completedAt: expect.any(String),
    jobs: { parties: "success", people: "success", friend_receipts: "success", attendance: "success", guild_photos: "success", messages: "success", notifications: "success" },
  });
  expect(Number.isFinite(Date.parse(marker.completedAt))).toBe(true);
  expect(body).not.toContain(failureDetail);
  expect(body).not.toContain("fixture-server");
});

test.each(Object.keys(jobs))("failure of %s is recorded independently, other purges and scheduled monitors still run", async (failedJob) => {
  const { put, results } = await tick({ failedJob });
  expect(put).toHaveBeenCalledTimes(1);
  const marker = JSON.parse(put.mock.calls[0][1]);
  expect(marker.jobs).toEqual(Object.fromEntries(Object.keys(jobs).map((job) => [job, job === failedJob ? "failure" : "success"])));
  expect(JSON.stringify(marker)).not.toContain(failureDetail);
  const failures = results.filter((result) => result.status === "rejected");
  expect(failures).toHaveLength(1);
  expect(failures[0].reason.message).toBe("Renfo privacy cleanup failed");
});

test.each([{ failMarker: true }, { missingKV: true }])("marker failure cannot suppress any purge or other scheduled monitor (%j)", async (options) => {
  const { put, results } = await tick(options);
  expect(put).toHaveBeenCalledTimes(options.missingKV ? 0 : 1);
  const failures = results.filter((result) => result.status === "rejected");
  expect(failures).toHaveLength(1);
  expect(failures[0].reason.message).toBe("Renfo privacy cleanup marker unavailable");
});

test("hourly outcome marker is not a public API or snapshot selection parameter", async () => {
  const get = vi.fn(async () => JSON.stringify({ private: "marker" }));
  const env = { FESTIVAL_SNAPSHOT_KV: { get, put: vi.fn() } };
  const request = new Request("https://web.renfo.app/api/privacy-cleanup/v1/" + scheduledTime);
  const result = await worker.fetch(request, env, { waitUntil() {} });
  expect(result.status).toBe(404);
  expect(await result.text()).not.toContain("marker");
  expect(get).not.toHaveBeenCalled();
});

test("a public catalog fallback always reads the fixed festival snapshot, never a requested marker key", async () => {
  const markerKey = "privacy-cleanup:v1:" + scheduledTime;
  const snapshot = { festivals: [], cachedAt: "2026-12-28T18:00:00Z" };
  const get = vi.fn(async (key) => key === markerKey ? JSON.stringify({ private: "marker" }) :
    key === "festival-feed-snapshot:v1" ? JSON.stringify(snapshot) : null);
  vi.stubGlobal("caches", { default: { match: vi.fn(async () => null) } });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
  const result = await worker.fetch(new Request("https://web.renfo.app/api/festivals?key=" + encodeURIComponent(markerKey)), {
    FESTIVAL_SNAPSHOT_KV: { get, put: vi.fn() }, SUPABASE_URL: "https://example.invalid", SUPABASE_API_KEY: "fixture-public",
  }, { waitUntil() {} });
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual([]);
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith("festival-feed-snapshot:v1");
});

test("unprovisioned notification cadence fails closed without touching hourly monitor jobs", async()=>{
  const fetch=vi.fn();vi.stubGlobal("fetch",fetch);
  const work=[];
  await worker.scheduled({scheduledTime,cron:"*/2 * * * *"},{},{waitUntil(promise){work.push(promise)}});
  await Promise.all(work);
  expect(fetch).not.toHaveBeenCalled();
  expect(monitoring.sources).not.toHaveBeenCalled();
  expect(monitoring.discovery).not.toHaveBeenCalled();
  expect(monitoring.routine).not.toHaveBeenCalled();
});
