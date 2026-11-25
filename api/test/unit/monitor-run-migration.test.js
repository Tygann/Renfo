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
      create table public.festivals (id integer primary key, is_published boolean);
      insert into public.festivals values (1, true), (2, false);
    `);
    await db.exec(readFileSync(new URL("../../supabase/migrations/20261125191038_unattended_festival_monitor_runs.sql", import.meta.url), "utf8"));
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
    await db.exec("set role authenticated");
    await expect(db.query("select * from claim_festival_monitor_job($1)", [run.id])).rejects.toThrow("permission denied");
  } finally {
    await db.close();
  }
});
