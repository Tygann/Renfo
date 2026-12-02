import { expect, test, vi } from "vitest";
import { runRoutineMonitor } from "../../domain/monitor-routine.js";
import { startManualMonitorBatch } from "../../domain/monitor-source-runner.js";
import { processDiscoveryJob } from "../../domain/monitor-discovery-job.js";

vi.mock("../../domain/monitor-source-runner.js", () => ({ startManualMonitorBatch: vi.fn() }));
vi.mock("../../domain/monitor-discovery-job.js", () => ({ processDiscoveryJob: vi.fn(), readDiscoveryJob: vi.fn() }));

test("a repeated routine start reuses the parent and recovery dispatches only the failed task", async () => {
  vi.useFakeTimers();
  try {
    let object;
    const bucket = {
      get: async () => object,
      put: async (_key, text, { onlyIf }) => {
        const matches = object ? onlyIf.get("If-Match") === object.httpEtag : onlyIf.get("If-None-Match") === "*";
        if (!matches) return null;
        object = { httpEtag: crypto.randomUUID(), json: async () => JSON.parse(text) };
        return object;
      },
    };
    const env = { SUBMISSION_ASSETS_PRIVATE: bucket };
    const id = crypto.randomUUID();
    startManualMonitorBatch.mockRejectedValueOnce(new Error("Database unavailable")).mockResolvedValueOnce({ id: "batch" });
    processDiscoveryJob.mockResolvedValueOnce({ id: "discovery" });
    const first = await runRoutineMonitor(env, null, {}, id);
    expect(first.discovery.runId).toBe("discovery");
    expect(first.dispatchedAt).toBeUndefined();
    expect(await runRoutineMonitor(env, null, {}, id)).toEqual(first);
    vi.advanceTimersByTime(60 * 60 * 1000);
    const recovered = await runRoutineMonitor(env, null, {});
    expect(recovered).toMatchObject({ id, checks: { batchId: "batch" }, discovery: { runId: "discovery" } });
    expect(recovered.dispatchedAt).toBeTruthy();
    expect(await runRoutineMonitor(env, null, {}, id)).toEqual(recovered);
    expect(startManualMonitorBatch).toHaveBeenCalledTimes(2);
    expect(processDiscoveryJob).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
