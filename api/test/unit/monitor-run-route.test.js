import { expect, test, vi } from "vitest";
import { authService } from "../../domain/auth.js";
import { handleMonitorRun } from "../../routes/monitor-progress.js";

const url = "https://web.renfo.app/api/admin/monitoring/run";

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

test("an authorized reviewer can manually run a check while scheduling is off", async () => {
  const auth = vi.spyOn(authService, "requireReviewer").mockResolvedValue({});
  const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(null));
  try {
    const env = { RENFO_SOURCE_MONITOR_ENABLED: "false", RENFO_MONITOR_SOURCES: "bundled",
      SUPABASE_URL: "https://database.example", SUPABASE_SERVICE_ROLE_KEY: "test-key" };
    const result = await handleMonitorRun(new Request(url, { method: "POST" }), env, {});
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ check: null });
    expect(new URL(fetcher.mock.calls[0][0]).pathname).toContain("claim_due_festival_monitor_job");
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally {
    fetcher.mockRestore();
    auth.mockRestore();
  }
});
