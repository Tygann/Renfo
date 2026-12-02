import { expect, test, vi } from "vitest";
import { authService } from "../../domain/auth.js";
import { handleMonitorRun, handleMonitorSchedule } from "../../routes/monitor-progress.js";
import { saveDiscoveryRun } from "../../domain/monitor-discovery-history.js";

const url = "https://web.renfo.app/api/admin/monitoring/run";

test("reviewers can retrieve saved discovery results independently from check progress", async () => {
  const objects = new Map();
  const bucket = {
    put: async (key, value) => objects.set(key, value),
    list: async ({ prefix, limit }) => ({
      objects: [...objects.keys()].filter(key => key.startsWith(prefix)).sort().slice(0, limit).map(key => ({ key })),
    }),
    get: async key => objects.has(key) ? { json: async () => JSON.parse(objects.get(key)) } : null,
  };
  const saved = await saveDiscoveryRun(bucket, { outcome: "leads_need_verification", leads: [{ name: "Example Faire" }] }, new Date().toISOString());
  const auth = vi.spyOn(authService, "requireReviewer")
    .mockResolvedValueOnce({ errorResponse: new Response(null, { status: 403 }) })
    .mockResolvedValue({});
  try {
    const request = new Request(`${url}?mode=discovery`);
    const env = { SUBMISSION_ASSETS_PRIVATE: bucket };
    expect((await handleMonitorRun(request, env, {})).status).toBe(403);
    expect(await (await handleMonitorRun(request, env, {})).json()).toEqual({ runs: [saved] });
  } finally {
    auth.mockRestore();
  }
});

test("only admins can change the schedule and the request must contain a boolean", async () => {
  const auth = vi.spyOn(authService, "requireReviewer").mockResolvedValue({ reviewerProfile: { role: "editor" } });
  const fetcher = vi.spyOn(globalThis, "fetch");
  const request = enabled => new Request("https://web.renfo.app/api/admin/monitoring/schedule", {
    method: "POST", body: JSON.stringify({ enabled }),
  });
  try {
    expect((await handleMonitorSchedule(request(true), {}, {})).status).toBe(403);
    auth.mockResolvedValue({ reviewerProfile: { role: "admin" } });
    expect((await handleMonitorSchedule(request("true"), {}, {})).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    fetcher.mockRestore();
    auth.mockRestore();
  }
});

test("manual source checks require a reviewer and a POST", async () => {
  const auth = vi.spyOn(authService, "requireReviewer")
    .mockResolvedValue({ errorResponse: new Response(null, { status: 403 }) });
  try {
    expect((await handleMonitorRun(new Request(url), {}, {})).status).toBe(405);
    expect(auth).not.toHaveBeenCalled();
    expect((await handleMonitorRun(new Request(url, { method: "POST" }), {}, {})).status).toBe(403);
  } finally {
    auth.mockRestore();
  }
});

test("an authorized reviewer starts a saved batch while scheduling is off", async () => {
  const auth = vi.spyOn(authService, "requireReviewer").mockResolvedValue({});
  const id = "784773be-829e-4d38-a30d-a75317d890c4";
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const path = new URL(input).pathname;
    if (path.endsWith("claim_manual_festival_monitor_job")) {
      return Response.json(fetcher.mock.calls.filter(([url]) => new URL(url).pathname === path).length === 1 ?
        { run_id: id, festival_id: 1, scope: "schedule", snapshots: [], attempts: 1, lease_token: id } : null);
    }
    if (path.endsWith("finish_festival_monitor_job")) return Response.json(true);
    return new Response("organizer page", { headers: { "Content-Type": "text/html" } });
  });
  try {
    const env = { RENFO_SOURCE_MONITOR_ENABLED: "false", RENFO_MONITOR_SOURCES: "bundled",
      SUPABASE_URL: "https://database.example", SUPABASE_SERVICE_ROLE_KEY: "test-key" };
    const waitUntil = vi.fn();
    const result = await handleMonitorRun(new Request(url, { method: "POST" }), env, {}, null, { waitUntil });
    expect(result.status).toBe(202);
    expect(await result.json()).toEqual({ batch: { id } });
    expect(waitUntil).toHaveBeenCalledOnce();
    await waitUntil.mock.calls[0][0];
    expect(JSON.parse(fetcher.mock.calls.at(-1)[1].body).p_run).toBe(id);
  } finally {
    fetcher.mockRestore();
    auth.mockRestore();
  }
});
