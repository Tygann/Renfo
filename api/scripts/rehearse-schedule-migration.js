// Local-only rehearsal; never connects to Supabase or writes production data.
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const assert = require("node:assert/strict");
const { PGlite } = require("@electric-sql/pglite");

async function main() {
  if (!process.argv[2]) throw new Error("Usage: node scripts/rehearse-schedule-migration.js <private-snapshot.json>. No environment variables or network writes.");
  const backup = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const db = new PGlite();
  try {
    const columns = backup.columns.map(({ name, type }) => `${JSON.stringify(name)} ${type}`).join(",");
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$select null::uuid$$;
      create table public.profiles(id uuid primary key,role text);
      create function public.has_role(text) returns boolean language sql as $$select false$$;
      create table public.festivals(${columns},primary key(id));
      create table public.festival_dates(id bigserial primary key,festival_id bigint not null references public.festivals(id) on delete cascade,start_date date not null,end_date date not null);
      alter table public.festivals enable row level security;
      alter table public.festival_dates enable row level security;
      create policy "public can read festivals" on public.festivals for select using(true);
      create policy "public can update festivals" on public.festivals for update using(true);
      grant select,update on public.festivals to anon,authenticated;
      create view public.public_festivals_feed as ${backup.feed_definition}`);
    await db.query("insert into public.festivals select * from jsonb_populate_recordset(null::public.festivals,$1)", [backup.festivals]);
    await db.query("insert into public.festival_dates select * from jsonb_populate_recordset(null::public.festival_dates,$1)", [backup.festival_dates]);
    const before = (await db.query("select to_jsonb(f) data from public.public_festivals_feed f order by id")).rows.map((r) => r.data);
    for (const file of ["20260926_017_festival_schedule_foundation.sql", "20260926_018_festival_schedule_review.sql", "20260926_019_festival_schedule_feed.sql", "20260926_020_distinct_tbd_seasons.sql"]) {
      await db.exec(readFileSync(resolve(__dirname, "../supabase/migrations", file), "utf8"));
    }
    const after = (await db.query("select to_jsonb(f)-array['season_id','season_timezone','schedule_completeness','opening_dates','schedule_version'] data from public.public_festivals_feed f order by id")).rows.map((r) => r.data);
    assert.deepEqual(after, before, "Legacy feed changed during migration");
    const oldDates = (await db.query("select jsonb_build_object('id',id,'festival_id',festival_id,'start_date',start_date,'end_date',end_date) data from public.festival_dates order by id")).rows.map((r) => r.data);
    assert.deepEqual(oldDates, backup.festival_dates, "Legacy date rows changed");
    const summary = (await db.query("select (select count(*) from festivals)::int festivals,(select count(*) from festival_seasons)::int seasons,(select count(*) from festival_dates)::int preserved_dates")).rows[0];
    console.log(JSON.stringify({ passed: true, unchangedFeedRecords: before.length, ...summary }));
  } finally { await db.close(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
