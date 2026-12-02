import { expect, test, vi } from "vitest";
import { authService } from "../../domain/auth.js";
import { handleMonitorAuditHistory, handleMonitorJournal } from "../../routes/monitor-journal.js";

const secret = "a".repeat(43);
const etag = `"${"b".repeat(32)}"`;

test("audit gap detail exposes only unresolved fields and safe evidence links", async () => {
  const id = "784773be-829e-4d38-a30d-a75317d890c4";
  const files = {
    [`queue-${id}.json`]: JSON.stringify({ fullSweep: true, selected: [{ id: 1, name: "Example Faire" }] }),
    [`audit-${id}-1.json`]: JSON.stringify({
      festivalId: 1, schedule: { status: "checked" },
      fields: { name: { status: "confirmed" }, website: {
        status: "conflict", notes: "Two organizer pages disagree", currentValue: "private",
        sourceUrls: ["https://example.com/faire", "javascript:alert(1)"],
      } },
    }),
  };
  const auth = vi.spyOn(authService, "requireReviewer").mockResolvedValue({});
  try {
    const result = await handleMonitorAuditHistory(new Request(`https://renfo.app/api/admin/monitoring/audits?run=${id}`),
      { SUBMISSION_ASSETS_PRIVATE: { get: async () => ({ json: async () => files }) } });
    expect(await result.json()).toEqual({ gaps: [{ festivalId: 1, name: "Example Faire", fields: [
      { field: "website", status: "conflict", notes: "Two organizer pages disagree", sources: ["https://example.com/faire"] },
    ] }] });
  } finally {
    auth.mockRestore();
  }
});

test("reviewers can see audit summaries without reading private evidence", async () => {
  const id = "784773be-829e-4d38-a30d-a75317d890c4";
  const older = "784773be-829e-4d38-a30d-a75317d890c5";
  const queue = JSON.stringify({ fullSweep: true, selected: [{ id: 1 }, { id: 2 }] });
  const files = {
    "active-run.json": JSON.stringify({ id, mode: "full", startedAt: "2026-12-01T12:00:00Z" }),
    [`queue-${id}.json`]: queue,
    [`queue-details-${id}.json`]: queue,
    [`queue-${older}.json`]: queue,
    [`queue-details-${older}.json`]: queue,
  };
  for (const [index, [run, scope, festivalId, state]] of [
    [id, "schedule", 1, "completed"], [id, "details", 1, "completed"],
    [id, "schedule", 2, "completed"], [id, "details", 2, "pending"],
    [older, "schedule", 1, "completed"],
  ].entries()) {
    files[`784773be-829e-4d38-a30d-a75317d8900${index}.json`] = JSON.stringify({
      run, state, endpoint: "/api/v1/monitoring/checks", stagedAt: "2026-11-30T12:00:00Z",
      body: { scope, festivalId, notes: "private evidence" },
    });
  }
  const get = vi.fn().mockResolvedValue({ json: async () => files });
  const env = { SUBMISSION_ASSETS_PRIVATE: { get } };
  const auth = vi.spyOn(authService, "requireReviewer")
    .mockResolvedValueOnce({ errorResponse: new Response(null, { status: 403 }) })
    .mockResolvedValue({ reviewerProfile: { role: "editor" } });
  try {
    expect((await handleMonitorAuditHistory(request(), env)).status).toBe(403);
    expect(get).not.toHaveBeenCalled();
    const response = await handleMonitorAuditHistory(request(), env);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ audits: [
      { id, open: true, ready: true, startedAt: "2026-12-01T12:00:00Z", lastActivityAt: "2026-12-01T12:00:00Z", outcome: "open", total: 2, checked: 1, attention: 0, proposalIds: [] },
      { id: older, open: false, ready: true, startedAt: "2026-11-30T12:00:00Z", lastActivityAt: "2026-11-30T12:00:00Z", outcome: "incomplete", total: 2, checked: 0, attention: 0, proposalIds: [] },
    ] });
  } finally {
    auth.mockRestore();
  }
});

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
