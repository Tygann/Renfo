import { afterEach, expect, test, vi } from "vitest";
import { forwardMonitorRequest } from "../../routes/monitor-bot.js";

const credential = "a".repeat(43);
const env = {
  RENFO_MONITOR_JOURNAL_SECRET: credential,
  RENFO_MONITOR_BOT_PASSWORD: "synthetic-password",
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_API_KEY: "sb_publishable_fixture",
};

afterEach(() => vi.unstubAllGlobals());

test("the monitor gateway does not authorize administrative routes", async () => {
  const route = vi.fn();
  const request = new Request("https://www.renfo.app/api/monitor-bot/api/admin/festival-edits", {
    headers: { Authorization: `Bearer ${credential}` },
  });
  expect((await forwardMonitorRequest(request, env, {}, route)).status).toBe(404);
  expect(route).not.toHaveBeenCalled();
});

test("the monitor gateway uses the verified bot token and preserves the idempotency key", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ user: { id: "d1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d" }, access_token: "fixture-token", expires_in: 3600 }))
    .mockImplementationOnce(async (_url, options) => {
      expect(options.headers.get("Authorization")).toBe("Bearer fixture-token");
      return Response.json([{ role: "user" }]);
    }));
  const request = new Request("https://www.renfo.app/api/monitor-bot/api/festival-edits", {
    method: "POST", headers: { Authorization: `Bearer ${credential}`, "Idempotency-Key": "fixture-key" }, body: "{}",
  });
  const result = await forwardMonitorRequest(request, env, {}, async (forwarded, url) => {
    expect(url.pathname).toBe("/api/festival-edits");
    expect(forwarded.headers.get("Authorization")).toBe("Bearer fixture-token");
    expect(forwarded.headers.get("Idempotency-Key")).toBe("fixture-key");
    expect(await forwarded.json()).toEqual({});
    return Response.json({ id: "fixture-edit" });
  });
  expect(result.status).toBe(200);
  expect(result.headers.get("Cache-Control")).toBe("no-store");
});
