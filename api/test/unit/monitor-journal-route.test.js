import { expect, test, vi } from "vitest";
import { handleMonitorJournal } from "../../routes/monitor-journal.js";

const secret = "a".repeat(43);
const etag = `"${"b".repeat(32)}"`;

function request(method = "GET", headers = {}, body) {
  return new Request("https://www.renfo.app/api/v1/monitoring/journal", {
    method,
    headers: { Authorization: `Bearer ${secret}`, ...headers },
    body,
  });
}

test("journal storage stays disabled without a secret and rejects unauthorized reads", async () => {
  const bucket = { get: vi.fn() };
  const env = { SUBMISSION_ASSETS_PRIVATE: bucket };
  expect((await handleMonitorJournal(request(), env)).status).toBe(404);
  env.RENFO_MONITOR_JOURNAL_SECRET = secret;
  expect((await handleMonitorJournal(request("GET", { Authorization: `Bearer ${"c".repeat(43)}` }), env)).status).toBe(401);
  expect(bucket.get).not.toHaveBeenCalled();
});

test("journal reads return the stored revision without caching", async () => {
  const env = {
    RENFO_MONITOR_JOURNAL_SECRET: secret,
    SUBMISSION_ASSETS_PRIVATE: { get: vi.fn().mockResolvedValue({ httpEtag: etag, body: "{}" }) },
  };
  const response = await handleMonitorJournal(request(), env);
  expect(response.headers.get("ETag")).toBe(etag);
  expect(response.headers.get("X-Renfo-Journal-ETag")).toBe(etag);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({});
});

test("journal writes require an atomic precondition and reject stale revisions", async () => {
  const put = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ httpEtag: etag });
  const env = { RENFO_MONITOR_JOURNAL_SECRET: secret, SUBMISSION_ASSETS_PRIVATE: { put } };
  expect((await handleMonitorJournal(request("PUT", {}, "{}"), env)).status).toBe(428);
  expect((await handleMonitorJournal(request("PUT", { "If-Match": etag, "Content-Length": "2" }, "{}"), env)).status).toBe(412);
  expect(put.mock.calls[0][2].onlyIf.get("If-Match")).toBe(etag);
  const response = await handleMonitorJournal(request("PUT", { "If-None-Match": "*", "Content-Length": "2" }, "{}"), env);
  expect(response.status).toBe(204);
  expect(put.mock.calls[1][2].onlyIf.get("If-None-Match")).toBe("*");
});
