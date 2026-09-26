-- READ ONLY. Run in the Supabase SQL editor and return all result sets.
-- No user emails, credentials, or submission notes are selected.
select table_name, column_name, data_type, udt_name, is_nullable,
       column_default, is_identity
from information_schema.columns
where table_schema = 'public'
  and table_name in ('festivals', 'festival_dates', 'festival_seasons',
                    'festival_edit_submissions', 'festival_create_submissions')
order by table_name, ordinal_position;

select c.conrelid::regclass as table_name, c.conname,
       pg_get_constraintdef(c.oid) as definition
from pg_constraint c
where c.conrelid in (to_regclass('public.festivals'), to_regclass('public.festival_dates'))
   or c.confrelid = to_regclass('public.festival_dates');

select schemaname, tablename, indexname, indexdef
from pg_indexes where schemaname = 'public'
and tablename in ('festivals', 'festival_dates');

select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies where schemaname = 'public'
and tablename in ('festivals', 'festival_dates');

select tgrelid::regclass as table_name, tgname, pg_get_triggerdef(oid) as definition,
       pg_get_functiondef(tgfoid) as function_definition
from pg_trigger where not tgisinternal
and tgrelid in (to_regclass('public.festivals'), to_regclass('public.festival_dates'));

select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and table_name in ('festivals', 'festival_dates');

select status, count(*) from public.festival_edit_submissions group by status;
select status, count(*) from public.festival_create_submissions group by status;

-- Date-only inventory: includes unknown columns without assuming their types.
select to_jsonb(d) as existing_date_record from public.festival_dates d;
select id, name, "dateBegin", "dateEnd", "timeBegin", "timeEnd"
from public.festivals order by id;
