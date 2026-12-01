import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";

test("monitor jobs survive an expired lease and close the run after all jobs settle", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.festivals (id integer primary key, is_published boolean, name text);
      insert into public.festivals values (1, true, 'Example Faire'), (2, false, 'Unpublished Faire');
    `);
    await db.exec(readFileSync(new URL("../../supabase/migrations/20261125212718_unattended_festival_monitor_runs.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("../../supabase/migrations/20261125214904_claim_due_festival_monitor_job.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("../../supabase/migrations/20261125224255_bound_monitor_expired_leases.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("../../supabase/migrations/20261201142220_manual_festival_monitor_batches.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("../../supabase/migrations/20261201145701_festival_monitor_schedule_settings.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("../../supabase/migrations/20261201193934_festival_monitor_retry_details.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("../../supabase/migrations/20261201204121_festival_monitor_all_due.sql", import.meta.url), "utf8"));
    const jobs = JSON.stringify([{ festival_id: 1, scope: "details" }, { festival_id: 1, scope: "assets" }, { festival_id: 2, scope: "assets" }]);
    const { rows: [run] } = await db.query("select start_festival_monitor_run('full', $1) as id", [jobs]);
    await expect(db.query("select start_festival_monitor_run('due', $1)", [jobs])).rejects.toThrow("festival_monitor_one_active_run");
    const claim = async () => (await db.query("select * from claim_festival_monitor_job($1)", [run.id])).rows[0];
    const finish = async (job, status) => (await db.query("select finish_festival_monitor_job($1,$2,$3,$4,$5,$6) as ok",
      [run.id, job.festival_id, job.scope, job.lease_token, status, JSON.stringify({ fixture: true })])).rows[0].ok;
    const asset = await claim();
    const details = await claim();
    expect(asset.scope).toBe("assets");
    expect(details.scope).toBe("details");
    expect(await claim()).toBeUndefined();
    await db.query("update festival_monitor_jobs set lease_expires_at = now() where lease_token = $1", [asset.lease_token]);
    const retry = await claim();
    expect(retry.attempts).toBe(2);
    expect(await finish(asset, "complete")).toBe(false);
    expect(await finish(retry, "complete")).toBe(true);
    expect(await finish(details, "blocked")).toBe(true);
    const { rows: [completed] } = await db.query("select finished_at from festival_monitor_runs where id = $1", [run.id]);
    expect(completed.finished_at).toBeInstanceOf(Date);
    const { rows: [summary] } = await db.query("select read_festival_monitor_progress() as run");
    expect(summary.run).toMatchObject({ id: run.id, total: 2, complete: 1, blocked: 1, running: 0, queued: 0 });
    const config = JSON.stringify([{ festival_id: 1, scope: "schedule", urls: ["https://example.com"], interval_hours: 24 }]);
    const claimDue = async () => (await db.query("select claim_due_festival_monitor_job($1) as job", [config])).rows[0].job;
    const due = await claimDue();
    expect(due).toMatchObject({ festival_id: 1, attempts: 1, snapshots: [] });
    expect(await claimDue()).toBeNull();
    const result = JSON.stringify({ sourceUrls: ["https://example.com"], snapshots: [{ hash: "baseline" }] });
    await db.query("select finish_festival_monitor_job($1,1,'schedule',$2,'complete',$3)", [due.run_id, due.lease_token, result]);
    expect(await claimDue()).toBeNull();
    await db.query("update festival_monitor_jobs set available_at = now() - interval '25 hours' where run_id = $1", [due.run_id]);
    const refreshed = await claimDue();
    expect(refreshed).toMatchObject({ attempts: 1, snapshots: [{ hash: "baseline" }] });
    await db.query("update festival_monitor_jobs set attempts=3, lease_expires_at=now() where run_id=$1", [refreshed.run_id]);
    expect(await claimDue()).toBeNull();
    const exhausted = (await db.query("select status,result from festival_monitor_jobs where run_id=$1", [refreshed.run_id])).rows[0];
    expect(exhausted).toMatchObject({ status: "blocked", result: { sourceUrls: ["https://example.com"],
      snapshots: [{ hash: "baseline" }], findings: [{ outcome: "source_invocation_attempts_exhausted" }] } });
    expect(await claimDue()).toBeNull();
    await db.exec("insert into public.festivals select id, true, 'Faire ' || id from generate_series(3,9) id");
    const manualConfig = JSON.stringify(Array.from({ length: 9 }, (_, index) => index + 1).flatMap(festival_id =>
      ["schedule", "assets"].map(scope => ({ festival_id, scope, urls: [`https://example.com/${scope}`], interval_hours: 24 }))));
    const manual = async (id = null) => (await db.query("select claim_manual_festival_monitor_job($1,$2) as job", [manualConfig, id])).rows[0].job;
    const first = await manual();
    const secondAttempt = await manual(first.run_id);
    expect(secondAttempt).toBeNull();
    const batchProgress = async () => (await db.query("select read_festival_monitor_progress() as run")).rows[0].run;
    expect(await batchProgress()).toMatchObject({ id: first.run_id, festivalTotal: 8, festivalSettled: 0, total: 16 });
    const retryResult = JSON.stringify({ findings: [
      { outcome: "source_unchanged" },
      { outcome: "source_http_error", retryable: true, sourceUrl: "https://example.com/private" },
    ] });
    await db.query("select finish_festival_monitor_job($1,$2,$3,$4,'queued',$5)", [
      first.run_id, first.festival_id, first.scope, first.lease_token, retryResult,
    ]);
    expect((await batchProgress()).nextRetry).toEqual({
      festivalName: "Example Faire", reason: "source_http_error",
    });
    await db.query("update festival_monitor_jobs set available_at = now() - interval '1 minute' where run_id=$1 and festival_id=$2 and scope=$3", [first.run_id, first.festival_id, first.scope]);
    const retried = await manual(first.run_id);
    expect(retried).toMatchObject({ festival_id: first.festival_id, scope: first.scope, attempts: 2 });
    const findings = JSON.stringify({ findings: [{ proposal: { proposalId: "pending-review" } }] });
    const finishManual = job => db.query("select finish_festival_monitor_job($1,$2,$3,$4,'complete',$5)", [
      job.run_id, job.festival_id, job.scope, job.lease_token, findings,
    ]);
    await finishManual(retried);
    const next = await manual(first.run_id);
    expect(next.festival_id).toBe(first.festival_id);
    await finishManual(next);
    expect(await batchProgress()).toMatchObject({ festivalSettled: 1, proposalIds: ["pending-review"] });
    const schedule = async () => (await db.query("select read_festival_monitor_schedule() as schedule")).rows[0].schedule;
    const setSchedule = enabled => db.query("select set_festival_monitor_schedule($1, null)", [enabled]);
    const tick = async (time) => (await db.query("select claim_scheduled_festival_monitor_job($1, $2) as job", [manualConfig, time])).rows[0].job;
    expect(await schedule()).toMatchObject({ enabled: false, nextRunAt: null, lastTickAt: null });
    let nextJob;
    while ((nextJob = await tick("2026-12-01T12:00:00Z"))) {
      expect(nextJob.run_id).toBe(first.run_id);
      await finishManual(nextJob);
    }
    expect(await batchProgress()).toMatchObject({ id: first.run_id, festivalSettled: 8, complete: 16, nextRetry: null });
    expect(await schedule()).toMatchObject({ enabled: false, lastTickAt: null, lastRun: null });
    await db.query("update festival_monitor_jobs set available_at = now() - interval '25 hours' where run_id = $1", [first.run_id]);
    await setSchedule(true);
    const scheduledJob = await tick("2026-12-01T13:00:00Z");
    expect(scheduledJob).toBeTruthy();
    expect(await tick("2026-12-01T13:00:00Z")).toBeNull();
    await setSchedule(false);
    expect(await tick("2026-12-01T14:00:00Z")).toBeNull();
    expect(await schedule()).toMatchObject({ enabled: false, nextRunAt: null, lastRun: { id: scheduledJob.run_id } });
    await db.exec("set role authenticated");
    await expect(db.query("select * from claim_festival_monitor_job($1)", [run.id])).rejects.toThrow("permission denied");
    await expect(claimDue()).rejects.toThrow("permission denied");
    await expect(setSchedule(true)).rejects.toThrow("permission denied");
    await expect(batchProgress()).rejects.toThrow("permission denied");
  } finally {
    await db.close();
  }
}, 15000);
