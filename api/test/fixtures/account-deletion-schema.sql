-- Synthetic subset of live auth and festival tables with the exact relevant
-- constraints; no real project rows, keys or credentials.
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key,is_anonymous boolean not null default false);
create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,not_after timestamptz);
create table auth.identities(id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,provider text not null);
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;
create table public.profiles(id uuid primary key references auth.users(id) on update cascade on delete cascade,username text,role text default 'user');
create table public.festivals(id integer primary key,name text,is_published boolean);
create table public.festival_dates(id integer primary key,festival_id integer references public.festivals(id),public_date date);
create table public.festival_checkins(id integer primary key,user_id uuid references auth.users(id) on delete cascade);
create table public.festival_create_submissions(id uuid primary key,submitted_by uuid not null references auth.users(id) on delete cascade,reviewed_by uuid references auth.users(id) on delete set null,review_notes text,asset_uploads jsonb);
create table public.festival_edit_submissions(id uuid primary key,submitted_by uuid not null references auth.users(id) on delete cascade,reviewed_by uuid references auth.users(id) on delete set null,review_notes text,asset_uploads jsonb);
create table public.festival_schedule_submissions(id uuid primary key,submitted_by uuid not null references auth.users(id),reviewed_by uuid references auth.users(id),review_notes text,status text not null,proposal jsonb not null,parent_edit_submission_id uuid unique references public.festival_edit_submissions(id) on delete restrict,parent_create_submission_id uuid unique references public.festival_create_submissions(id) on delete restrict);
create table public.festival_schedule_revisions(id bigint primary key,submission_id uuid unique references public.festival_schedule_submissions(id),changed_by uuid references auth.users(id),applied_values jsonb not null);
create table public.festival_monitoring_checks(id uuid primary key,actor_id uuid not null references auth.users(id) on delete cascade,submission_id uuid references public.festival_schedule_submissions(id) on delete restrict,edit_submission_id uuid references public.festival_edit_submissions(id) on delete restrict);
create table public.festival_monitoring_state(actor_id uuid primary key references auth.users(id) on delete cascade,last_check_id uuid not null references public.festival_monitoring_checks(id) on delete restrict);
create function public.delete_user() returns void language sql security definer as $$delete from auth.users where id=auth.uid()$$;
grant execute on function public.delete_user() to anon,authenticated;
grant select on public.profiles,public.festivals to service_role;grant usage on schema auth to service_role,authenticated,anon;
create function public.fixture_id(n int) returns uuid language sql immutable as $$select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
insert into auth.users select public.fixture_id(n),n=4 from generate_series(1,5) n;
insert into public.profiles(id,username) select id,'Fixture member' from auth.users;
insert into auth.sessions select public.fixture_id(100+n),public.fixture_id(n),case when n=5 then now()-interval '1 hour' else null end from generate_series(1,5) n;
insert into auth.identities values(public.fixture_id(201),public.fixture_id(1),'apple'),(public.fixture_id(202),public.fixture_id(2),'email');
insert into public.festivals values(1,'Fixture faire',true);
insert into public.festival_dates values(1,1,'2027-01-01');
insert into public.festival_checkins values(1,public.fixture_id(1)),(2,public.fixture_id(2));
insert into public.festival_create_submissions values(public.fixture_id(301),public.fixture_id(1),public.fixture_id(2),'other reviewer note','{}'),(public.fixture_id(302),public.fixture_id(2),public.fixture_id(1),'own reviewer note','{}');
insert into public.festival_edit_submissions values(public.fixture_id(303),public.fixture_id(1),public.fixture_id(2),'other reviewer note','{}'),(public.fixture_id(304),public.fixture_id(2),public.fixture_id(1),'own reviewer note','{}');
insert into public.festival_schedule_submissions values
 (public.fixture_id(401),public.fixture_id(1),public.fixture_id(2),'approved own proposal note','approved','{"date":"2027-01-01","submissionNotes":"actor private notes","evidence":[{"url":"https://example.invalid","excerpt":"actor private excerpt"}]}',public.fixture_id(303),null),
 (public.fixture_id(402),public.fixture_id(1),null,'pending personal note','pending','{"date":"2027-01-02"}',null,public.fixture_id(301)),
 (public.fixture_id(403),public.fixture_id(1),public.fixture_id(2),'rejected personal note','rejected','{"date":"2027-01-03"}',null,null),
 (public.fixture_id(404),public.fixture_id(2),public.fixture_id(1),'owned review note','approved','{"date":"2027-01-04"}',public.fixture_id(304),public.fixture_id(302));
insert into public.festival_schedule_revisions values(1,public.fixture_id(401),public.fixture_id(1),'{"date":"2027-01-01"}'),(2,public.fixture_id(404),public.fixture_id(2),'{"date":"2027-01-04"}');
insert into public.festival_monitoring_checks values(public.fixture_id(501),public.fixture_id(1),public.fixture_id(401),public.fixture_id(303)),(public.fixture_id(502),public.fixture_id(2),public.fixture_id(402),public.fixture_id(303));
insert into public.festival_monitoring_state values(public.fixture_id(1),public.fixture_id(501)),(public.fixture_id(2),public.fixture_id(502));
