import { expect, test, vi } from "vitest";
import { comparePublishedAsset, inspectMonitorSource, proposeVerifiedAsset, runScheduledSourceChecks } from "../../domain/monitor-source-runner.js";

const source = { url: "https://organizer.example/map.png", scope: "assets" };
const asset = (body, etag = '"origin-revision"') => new Response(body, {
  headers: { "Content-Type": "image/png", ETag: etag },
});

test("manual asset checks compare published bytes and require exact permissions to stage an upload", async () => {
  const configured = { ...source, festivalId: 7, assetType: "map" };
  const snapshot = (await inspectMonitorSource(configured, null, async () => asset("candidate image"))).snapshot;
  const call = vi.fn(async (endpoint, write) => {
    if (endpoint === "/api/festivals") return Response.json([{ id: 7, mapKey: "festivals/7/current.png" }]);
    if (endpoint.includes("?")) return Response.json([]);
    if (endpoint === "/api/festival-edits") return Response.json({ id: write.key, status: "pending" });
    return Response.json({});
  });
  const comparison = await comparePublishedAsset(configured, snapshot, call, async () => asset("current image"));
  expect(comparison.outcome).toBe("asset_difference_needs_review");
  expect(await proposeVerifiedAsset(configured, snapshot, comparison, call)).toEqual(comparison);
  expect(call).toHaveBeenCalledTimes(1);
  const page = (await inspectMonitorSource(configured, null, async () => asset("permission"))).snapshot;
  const permissionUrl = "https://organizer.example/permissions";
  const fetcher = async url => asset(String(url) === permissionUrl ? "permission" : "candidate image");
  const verified = { ...configured, replacementEvidence: {
    candidateHash: snapshot.hash, publishedHash: comparison.publishedHash, permissionPageHash: page.hash,
    permissionUrl, organizerClaim: "The organizer published this year's map.",
    permissionClaim: "The organizer authorizes Renfo to display this revision.",
  } };
  expect(await proposeVerifiedAsset(verified, snapshot, comparison, call, fetcher))
    .toMatchObject({ outcome: "asset_proposal_recorded" });
  expect(call.mock.calls.at(-1)[1].form.get("assetType")).toBe("map");
  expect(await call.mock.calls.at(-1)[1].form.get("file").text()).toBe("candidate image");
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

test("fingerprints stay compatible and oversized assets are not saved", async () => {
  const baseline = await inspectMonitorSource(source, null, async () => asset("abc"));
  expect(baseline.snapshot.hash).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  const oversized = await inspectMonitorSource(source, baseline.snapshot,
    async () => asset(new Uint8Array(4 * 1024 * 1024 + 1)));
  expect(oversized).toEqual({ outcome: "source_empty_or_too_large" });
});

test("a disabled scheduled tick does not fetch organizer sources", async () => {
  const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(null));
  try {
    await runScheduledSourceChecks({ RENFO_MONITOR_SOURCES: "bundled", SUPABASE_URL: "https://database.example",
      SUPABASE_SERVICE_ROLE_KEY: "test-key" }, null, Date.UTC(2026, 11, 1));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0][0])).toContain("claim_scheduled_festival_monitor_job");
  } finally {
    fetcher.mockRestore();
  }
});

test("oversized source groups stop before database work", async () => {
  const fetcher = vi.spyOn(globalThis, "fetch");
  try {
    const sources = Array.from({ length: 4 }, (_, index) => ({
      festivalId: 1, scope: "assets", intervalHours: 24, url: `https://organizer.example/map${index}.png`,
    }));
    await expect(runScheduledSourceChecks({
      RENFO_MONITOR_SOURCES: JSON.stringify(sources) })).rejects.toThrow("Too many sources");
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    fetcher.mockRestore();
  }
});

test("one tick checks one source group and a later tick retries the leased job", async () => {
  const results = [];
  let attempts = 0;
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, options) => {
    const url = new URL(input);
    if (url.hostname === "organizer.example") {
      return attempts === 1 ? new Response(null, { status: 503 }) : asset(new Uint8Array(3 * 1024 * 1024));
    }
    switch (url.pathname.split("/").at(-1)) {
      case "claim_scheduled_festival_monitor_job": return Response.json({ run_id: "pilot", festival_id: 1, scope: "assets",
        lease_token: `lease-${++attempts}`, attempts, snapshots: [] });
      case "claim_manual_festival_monitor_job": return Response.json(null);
      case "finish_festival_monitor_job": results.push(JSON.parse(options.body)); return Response.json(true);
      default: throw new Error(`Unexpected pilot request to ${url.href}`);
    }
  });
  try {
    const env = { SUPABASE_URL: "https://database.example", SUPABASE_SERVICE_ROLE_KEY: "test-key",
      RENFO_MONITOR_SOURCES: JSON.stringify([{ ...source, festivalId: 1, intervalHours: 24 }]) };
    await runScheduledSourceChecks(env, null, Date.UTC(2026, 11, 1));
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(results).toMatchObject([{ p_lease: "lease-1", p_status: "queued" }]);
    fetcher.mockClear();
    await runScheduledSourceChecks(env, null, Date.UTC(2026, 11, 1, 1));
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(results[1]).toMatchObject({ p_lease: "lease-2", p_status: "complete",
      p_result: { findings: [{ outcome: "source_baseline_captured" }] } });
  } finally {
    fetcher.mockRestore();
  }
});
