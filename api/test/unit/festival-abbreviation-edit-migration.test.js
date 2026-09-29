import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

let db;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema auth;
    create function auth.role() returns text language sql as $$select 'service_role'::text$$;
    create table public.profiles(id uuid primary key, role text);
    insert into public.profiles values ('10000000-0000-4000-8000-000000000002','admin');
    create table public.festivals(
      id bigint primary key, name text, abbreviation text, address text, attendance integer,
      city text, "dateBegin" date, "dateEnd" date, description text, discontinued boolean,
      email text, established bigint, facebook text, instagram text, latitude double precision,
      longitude double precision, "lostAndFound" text, "logoKey" text, "mapKey" text,
      "campKey" text, phone text, "placeID" text, state text, status text, tickets text,
      "timeBegin" time, "timeEnd" time, website text, x text, youtube text, zip text,
      modified timestamptz
    );
    insert into public.festivals(id,name,abbreviation) values (1,'Example Faire','OLD');
    create table public.festival_edit_submissions(
      id uuid primary key, festival_id bigint, status text, proposed_changes jsonb,
      review_notes text, reviewed_by uuid, reviewed_at timestamptz
    );
    create table public.festival_revision_log(
      festival_id bigint, submission_id uuid, changed_by uuid,
      previous_values jsonb, applied_values jsonb
    );
    create function public.normalize_submission_asset_keys(jsonb) returns jsonb
      language sql as $$select $1$$;
    create function public.map_submission_festival_json_to_db_columns(jsonb) returns jsonb
      language sql as $$select jsonb_build_object('abbreviation',$1->'abbreviation')$$;
    insert into public.festival_edit_submissions(id,festival_id,status,proposed_changes)
      values ('10000000-0000-4000-8000-000000000003',1,'pending','{"abbreviation":"NEW"}');
  `);
  await db.exec(readFileSync(new URL("../../supabase/migrations/20260929_026_festival_abbreviation_edits.sql", import.meta.url), "utf8"));
}, 30000);
afterAll(async () => { await db?.close(); });

it("applies a reviewed abbreviation and records its previous value", async () => {
  const result = await db.query("select public.approve_festival_edit_submission($1,$2) result", [
    "10000000-0000-4000-8000-000000000003", "10000000-0000-4000-8000-000000000002",
  ]);
  expect(result.rows[0].result.submission.status).toBe("approved");
  expect((await db.query("select abbreviation from festivals where id=1")).rows[0].abbreviation).toBe("NEW");
  const revision = (await db.query("select previous_values,applied_values from festival_revision_log")).rows[0];
  expect(revision.previous_values.abbreviation).toBe("OLD");
  expect(revision.applied_values.abbreviation).toBe("NEW");
});
