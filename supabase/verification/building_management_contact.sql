-- Read-only verification for 20261206090000_building_management_contact.sql.
-- Run in the Supabase SQL editor after applying the migration. Every check raises on failure.
-- The script only reads catalog and table data and ends with rollback.
begin;
set local statement_timeout = '60s';

do $verify$
declare
  v_column text;
  v_constraint text;
begin
  foreach v_column in array array['management_contact_phone', 'management_contact_zalo'] loop
    if not exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'buildings'
         and column_name = v_column and data_type = 'text' and is_nullable = 'YES'
    ) then
      raise exception 'BUILDING_MANAGEMENT_CONTACT_COLUMN_MISSING column=%', v_column;
    end if;
  end loop;

  foreach v_constraint in array array[
    'buildings_management_contact_phone_format',
    'buildings_management_contact_zalo_format'
  ] loop
    if not exists (
      select 1 from pg_catalog.pg_constraint c
       where c.conrelid = 'public.buildings'::regclass and c.conname = v_constraint
         and c.contype = 'c' and c.convalidated
    ) then
      raise exception 'BUILDING_MANAGEMENT_CONTACT_CONSTRAINT_MISSING constraint=%', v_constraint;
    end if;
  end loop;

  -- Every stored value is already normalised (the constraint is validated, this documents intent).
  if exists (
    select 1 from public.buildings
     where (management_contact_phone is not null and management_contact_phone !~ '^0[0-9]{9}$')
        or (management_contact_zalo is not null and management_contact_zalo !~ '^0[0-9]{9}$')
  ) then
    raise exception 'BUILDING_MANAGEMENT_CONTACT_INVALID_VALUE';
  end if;

  -- Browser roles still go through RLS (the app reads and writes these columns via service_role).
  if not exists (
    select 1 from pg_catalog.pg_class c
     where c.oid = 'public.buildings'::regclass and c.relrowsecurity
  ) then
    raise exception 'BUILDING_MANAGEMENT_CONTACT_RLS_DISABLED';
  end if;
end;
$verify$;

rollback;
