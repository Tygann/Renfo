import { expect, test, vi } from "vitest";
import { inspectMonitorSource, runScheduledSourceChecks } from "../../domain/monitor-source-runner.js";

const source = { url: "https://organizer.example/map.png", scope: "assets" };
const asset = (body, etag = '"origin-revision"') => new Response(body, {
  headers: { "Content-Type": "image/png", ETag: etag },
});

test("source checks establish a baseline and identify changed asset bytes", async () => {
  const first = await inspectMonitorSource(source, null, async () => asset("map A"));
  expect(first.outcome).toBe("source_baseline_captured");
  const same = await inspectMonitorSource(source, first.snapshot, async () => asset("map A", '"different-etag"'));
  expect(same.outcome).toBe("source_unchanged");
  const changed = await inspectMonitorSource(source, same.snapshot, async () => asset("map B"));
  expect(changed.outcome).toBe("source_changed");
  expect(changed.snapshot.hash).not.toBe(first.snapshot.hash);
});

test("conditional results reuse the baseline and redirects never become evidence", async () => {
  const baseline = { url: source.url, etag: '"map"', hash: "baseline" };
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 304 }))
    .mockResolvedValueOnce(Response.redirect("https://elsewhere.example/", 302));
  expect(await inspectMonitorSource(source, baseline, fetcher)).toEqual({ outcome: "source_unchanged", snapshot: baseline });
  expect(fetcher.mock.calls[0][1].headers.get("If-None-Match")).toBe('"map"');
  expect(fetcher.mock.calls[0][1].redirect).toBe("manual");
  expect(await inspectMonitorSource(source, baseline, fetcher)).toMatchObject({ outcome: "source_http_error", httpStatus: 302 });
});

test("disabled scheduling makes no database requests", async () => {
  const fetcher = vi.spyOn(globalThis, "fetch");
  try {
    await runScheduledSourceChecks({});
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    fetcher.mockRestore();
  }
});
