import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, afterEach, expect, it } from "vitest";

const actor = "10000000-0000-4000-8000-000000000001";
const reviewer = "10000000-0000-4000-8000-000000000002";
const editId = "10000000-0000-4000-8000-000000000003";
const createId = "10000000-0000-4000-8000-000000000004";
const placeholder = "10000000-0000-4000-8000-000000000005";
let db;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.role() returns text language sql as $$select 'service_role'::text$$;
    create table public.profiles(id uuid primary key, role text);
    insert into public.profiles values ('${reviewer}','admin');
    create table public.festivals(id bigint primary key, name text, schedule_version bigint not null default 0, legacy_season_id uuid);
    insert into public.festivals values (1,'Original',0,null);
    create table public.festival_create_submissions(id uuid primary key, submitted_by uuid,
      status text default 'pending', proposed_festival jsonb, created_festival_id integer);
    create function public.approve_festival_create_submission(uuid,uuid,text,integer,jsonb)
      returns jsonb language plpgsql as $$
      declare result jsonb;
      begin
        insert into public.festivals values (2,'New faire',1,'${placeholder}');
        update public.festival_create_submissions as c set status='approved',created_festival_id=2
          where id=$1 returning jsonb_build_object('submission',to_jsonb(c),'festival',jsonb_build_object('id',2)) into result;
        return result;
      end $$;
    create table public.festival_edit_submissions(
      id uuid primary key, festival_id bigint, submitted_by uuid, status text default 'pending',
      proposed_changes jsonb not null default '{}'::jsonb, reviewed_by uuid, reviewed_at timestamptz,
      review_notes text
    );
    create table public.festival_schedule_submissions(
      id uuid primary key default gen_random_uuid(), festival_id bigint, submitted_by uuid,
      idempotency_key uuid, status text default 'pending', proposal jsonb
    );
    create function public.approve_festival_edit_submission(p_submission_id uuid,p_reviewer_id uuid,p_review_notes text,p_asset_keys jsonb)
      returns jsonb language plpgsql as $$
      declare result jsonb;
      begin
        update public.festivals set name=(select proposed_changes->>'name' from public.festival_edit_submissions where id=p_submission_id) where id=1;
        update public.festival_edit_submissions as e set status='approved',reviewed_by=p_reviewer_id
          where id=p_submission_id returning jsonb_build_object('submission',to_jsonb(e)) into result;
        return result;
      end $$;
    create function public.submit_festival_schedule(p_actor uuid,p_key uuid,p_proposal jsonb)
      returns jsonb language plpgsql as $$
      declare child public.festival_schedule_submissions;
      begin
        insert into public.festival_schedule_submissions(festival_id,submitted_by,idempotency_key,proposal)
          values((p_proposal->>'festivalId')::bigint,p_actor,p_key,p_proposal) returning * into child;
        return to_jsonb(child);
      end $$;
    create function public.review_festival_schedule(p_submission uuid,p_actor uuid,p_action text,p_notes text)
      returns jsonb language plpgsql as $$
      declare child public.festival_schedule_submissions;
      begin
        select * into child from public.festival_schedule_submissions where id=p_submission;
        if child.proposal->>'testFailure' = 'true' then raise exception 'invalid_schedule_fields'; end if;
        if (child.proposal->>'expectedVersion')::bigint<>(select schedule_version from public.festivals where id=child.festival_id)
          then raise exception 'stale_schedule_version'; end if;
        update public.festival_schedule_submissions set status='approved' where id=p_submission returning * into child;
        update public.festivals set schedule_version=schedule_version+1 where id=child.festival_id;
        return to_jsonb(child);
      end $$;
  `);
  await db.exec(readFileSync(new URL("../../supabase/migrations/20260928_024_unified_festival_edit_review.sql", import.meta.url), "utf8"));
  await db.exec(readFileSync(new URL("../../supabase/migrations/20261125223027_new_festival_schedule.sql", import.meta.url), "utf8"));
}, 30000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => { await db.exec("begin"); });
afterEach(async () => { await db.exec("rollback"); });

async function insertEdit(changes, schedule) {
  await db.query("insert into festival_edit_submissions(id,festival_id,submitted_by,proposed_changes,schedule_proposal) values($1,1,$2,$3,$4)",
    [editId, actor, changes, schedule]);
}
async function approve() {
  return (await db.query("select public.approve_festival_edit_with_schedule($1,$2,null,'{}'::jsonb) result", [editId, reviewer])).rows[0].result;
}

async function insertCreate(schedule) {
  await db.query("insert into festival_create_submissions(id,submitted_by,proposed_festival,schedule_proposal) values($1,$2,$3,$4)",
    [createId, actor, { name: "New faire" }, schedule]);
}

async function approveCreate() {
  return (await db.query("select public.approve_festival_create_with_schedule($1,$2) result", [createId, reviewer])).rows[0].result;
}

it("binds a new festival schedule to the generated placeholder and approves both", async () => {
  await insertCreate({ dates: [{ startDate: "2027-04-24" }, { startDate: "2027-05-01" }] });
  expect((await approveCreate()).submission.status).toBe("approved");
  const child = (await db.query("select status,parent_create_submission_id,proposal from festival_schedule_submissions")).rows[0];
  expect(child).toMatchObject({ status: "approved", parent_create_submission_id: createId,
    proposal: { festivalId: 2, expectedVersion: 1, seasonId: placeholder, dates: [{ startDate: "2027-04-24" }, { startDate: "2027-05-01" }] } });
});

it("rolls back creation and approval if publishing the new schedule fails", async () => {
  await insertCreate({ testFailure: true });
  await db.exec("savepoint invalid_schedule");
  await expect(approveCreate()).rejects.toThrow("invalid_schedule_fields");
  await db.exec("rollback to savepoint invalid_schedule");
  expect((await db.query("select id from festivals where id=2")).rows).toEqual([]);
  expect((await db.query("select status from festival_create_submissions")).rows[0].status).toBe("pending");
});

it("approves festival fields and schedule through one edit decision", async () => {
  await insertEdit({ name: "Updated" }, { festivalId: 1, expectedVersion: 0 });
  expect((await approve()).submission.status).toBe("approved");
  expect((await db.query("select name,schedule_version from festivals where id=1")).rows[0]).toEqual({ name: "Updated", schedule_version: 1 });
  const child = (await db.query("select status,parent_edit_submission_id from festival_schedule_submissions")).rows[0];
  expect(child).toEqual({ status: "approved", parent_edit_submission_id: editId });
});

it("allows a schedule-only festival edit", async () => {
  await insertEdit({}, { festivalId: 1, expectedVersion: 0 });
  expect((await approve()).submission.status).toBe("approved");
  expect((await db.query("select name,schedule_version from festivals where id=1")).rows[0]).toEqual({ name: "Original", schedule_version: 1 });
});

it("delegates older listing-only edits to the existing approval workflow", async () => {
  await insertEdit({ name: "Legacy edit" }, null);
  expect((await approve()).submission.status).toBe("approved");
  expect((await db.query("select name,schedule_version from festivals where id=1")).rows[0]).toEqual({ name: "Legacy edit", schedule_version: 0 });
  expect((await db.query("select count(*)::int n from festival_schedule_submissions")).rows[0].n).toBe(0);
});

it("rolls listing approval back when the schedule is stale", async () => {
  await insertEdit({ name: "Updated" }, { festivalId: 1, expectedVersion: 99 });
  await db.exec("savepoint stale");
  await expect(approve()).rejects.toThrow("stale_schedule_version");
  await db.exec("rollback to savepoint stale");
  expect((await db.query("select name from festivals where id=1")).rows[0].name).toBe("Original");
  expect((await db.query("select status from festival_edit_submissions where id=$1", [editId])).rows[0].status).toBe("pending");
  expect((await db.query("select count(*)::int n from festival_schedule_submissions")).rows[0].n).toBe(0);
});

it("keeps the submitted schedule immutable during review", async () => {
  await insertEdit({}, { festivalId: 1, expectedVersion: 0 });
  await db.exec("savepoint immutable");
  await expect(db.query("update festival_edit_submissions set schedule_proposal=$1 where id=$2",
    [{ festivalId: 1, expectedVersion: 1 }, editId])).rejects.toThrow("schedule_proposal_immutable");
  await db.exec("rollback to savepoint immutable");
});
