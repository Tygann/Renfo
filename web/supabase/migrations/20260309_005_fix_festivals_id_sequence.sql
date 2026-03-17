-- Migration: repair the published festivals id generator after manual imports.
--
-- Some environments were seeded with explicit `public.festivals.id` values.
-- When the backing sequence is not advanced to the current max id, later inserts
-- can fail with duplicate key violations such as `Key (id)=(8) already exists`.

do $$
declare
  festivals_table regclass := to_regclass('public.festivals');
  festivals_id_sequence text;
  max_festival_id bigint;
begin
  if festivals_table is null then
    raise notice 'Skipping festivals id sequence repair because public.festivals does not exist.';
    return;
  end if;

  select pg_get_serial_sequence('public.festivals', 'id')
    into festivals_id_sequence;

  if festivals_id_sequence is null then
    create sequence if not exists public.festivals_id_seq as bigint;
    alter sequence public.festivals_id_seq owned by public.festivals.id;
    alter table public.festivals
      alter column id set default nextval('public.festivals_id_seq'::regclass);
    festivals_id_sequence := 'public.festivals_id_seq';
  end if;

  execute 'select coalesce(max(id), 0) from public.festivals'
    into max_festival_id;

  if max_festival_id > 0 then
    perform setval(festivals_id_sequence, max_festival_id, true);
  else
    perform setval(festivals_id_sequence, 1, false);
  end if;
end;
$$;
