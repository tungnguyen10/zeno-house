-- Read-only production baseline discovery for the three tenant-portal migrations.
-- Run as postgres in the authorized project's SQL Editor before applying changes.
-- One catalog snapshot; returns no tenant, invoice, credential or Auth-user values.
-- Object presence is not proof of matching definitions or successful rollout.
with target_tables(table_name) as (
  values ('tenants'), ('support_requests'), ('contracts'), ('contract_occupants'),
    ('invoices'), ('billing_periods'), ('audit_events')
), relation_inventory as (
  select target.table_name, relation.oid, relation.relrowsecurity,
    relation.relkind, relation.reltuples::bigint as estimated_rows
  from target_tables target
  left join pg_catalog.pg_class relation
    on relation.oid = pg_catalog.to_regclass('public.' || target.table_name)
), target_functions(signature) as (
  values
    ('public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid)'),
    ('public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid,timestamptz,text)'),
    ('public.set_support_request_updated_at()'),
    ('public.validate_support_request_invoice_context()')
), function_inventory as (
  select target.signature, procedure.oid, procedure.prosecdef,
    procedure.proconfig, procedure.pronargdefaults,
    case when procedure.oid is not null
      then md5(pg_catalog.pg_get_functiondef(procedure.oid)) end as definition_md5
  from target_functions target
  left join pg_catalog.pg_proc procedure
    on procedure.oid = pg_catalog.to_regprocedure(target.signature)
), browser_and_server_roles as (
  select oid, rolname
  from pg_catalog.pg_roles
  where rolname in ('anon', 'authenticated', 'service_role')
)
select pg_catalog.jsonb_build_object(
  'observed_at', current_timestamp,
  'database', current_database(),
  'actor_role', current_user,
  'server_version', current_setting('server_version'),
  'existing_auth_actor_available', exists (select 1 from auth.users limit 1),
  'tables', (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'name', table_name, 'exists', oid is not null,
      'rls_enabled', relrowsecurity, 'kind', relkind, 'estimated_rows', estimated_rows
    ) order by table_name)
    from relation_inventory
  ),
  'role_privileges', (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'table', relation.table_name, 'role', actor.rolname,
      'any_column_select', pg_catalog.has_any_column_privilege(actor.oid, relation.oid, 'SELECT'),
      'any_column_insert', pg_catalog.has_any_column_privilege(actor.oid, relation.oid, 'INSERT'),
      'any_column_update', pg_catalog.has_any_column_privilege(actor.oid, relation.oid, 'UPDATE'),
      'table_delete', pg_catalog.has_table_privilege(actor.oid, relation.oid, 'DELETE')
    ) order by relation.table_name, actor.rolname)
    from relation_inventory relation cross join browser_and_server_roles actor
    where relation.oid is not null
  ),
  'support_columns', (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'name', attribute.attname,
      'type', pg_catalog.format_type(attribute.atttypid, attribute.atttypmod),
      'not_null', attribute.attnotnull
    ) order by attribute.attnum)
    from pg_catalog.pg_attribute attribute
    where attribute.attrelid = pg_catalog.to_regclass('public.support_requests')
      and attribute.attnum > 0 and not attribute.attisdropped
  ),
  'audit_columns', (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'name', attribute.attname,
      'type', pg_catalog.format_type(attribute.atttypid, attribute.atttypmod),
      'not_null', attribute.attnotnull
    ) order by attribute.attnum)
    from pg_catalog.pg_attribute attribute
    where attribute.attrelid = pg_catalog.to_regclass('public.audit_events')
      and attribute.attnum > 0 and not attribute.attisdropped
  ),
  'support_indexes', (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'name', index_relation.relname,
      'definition', pg_catalog.pg_get_indexdef(index_row.indexrelid),
      'valid', index_row.indisvalid, 'ready', index_row.indisready
    ) order by index_relation.relname)
    from pg_catalog.pg_index index_row
    join pg_catalog.pg_class index_relation on index_relation.oid = index_row.indexrelid
    where index_row.indrelid = pg_catalog.to_regclass('public.support_requests')
  ),
  'constraints', (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'table', constraint_row.conrelid::regclass::text,
      'name', constraint_row.conname,
      'definition', pg_catalog.pg_get_constraintdef(constraint_row.oid),
      'validated', constraint_row.convalidated,
      'deferrable', constraint_row.condeferrable,
      'initially_deferred', constraint_row.condeferred
    ) order by constraint_row.conrelid::regclass::text, constraint_row.conname)
    from pg_catalog.pg_constraint constraint_row
    where constraint_row.conrelid = pg_catalog.to_regclass('public.support_requests')
      or (constraint_row.conrelid = pg_catalog.to_regclass('public.audit_events')
        and constraint_row.contype in ('f', 'c'))
  ),
  'functions', (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'signature', routine.signature, 'exists', routine.oid is not null,
      'security_definer', routine.prosecdef, 'settings', routine.proconfig,
      'default_arguments', routine.pronargdefaults, 'definition_md5', routine.definition_md5,
      'role_execute', (
        select pg_catalog.jsonb_object_agg(actor.rolname,
          pg_catalog.has_function_privilege(actor.oid, routine.oid, 'EXECUTE'))
        from browser_and_server_roles actor
      )
    ) order by routine.signature)
    from function_inventory routine
  ),
  'fixture_table_triggers', (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'table', trigger_row.tgrelid::regclass::text,
      'name', trigger_row.tgname, 'enabled', trigger_row.tgenabled,
      'function', trigger_row.tgfoid::regprocedure::text,
      'definition', pg_catalog.pg_get_triggerdef(trigger_row.oid)
    ) order by trigger_row.tgrelid::regclass::text, trigger_row.tgname)
    from pg_catalog.pg_trigger trigger_row
    where not trigger_row.tgisinternal
      and trigger_row.tgrelid = any(array[
        pg_catalog.to_regclass('public.buildings'), pg_catalog.to_regclass('public.rooms'),
        pg_catalog.to_regclass('public.tenants'), pg_catalog.to_regclass('public.contracts'),
        pg_catalog.to_regclass('public.billing_periods'), pg_catalog.to_regclass('public.invoices'),
        pg_catalog.to_regclass('public.support_requests'), pg_catalog.to_regclass('public.audit_events')
      ])
  ),
  'support_policies', (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'name', policyname, 'command', cmd, 'roles', roles,
      'permissive', permissive, 'using', qual, 'with_check', with_check
    ) order by policyname)
    from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'support_requests'
  ),
  'storage_write_policies', (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'name', policyname, 'command', cmd, 'roles', roles,
      'permissive', permissive, 'using', qual, 'with_check', with_check
    ) order by policyname)
    from pg_catalog.pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  )
) as tenant_portal_production_preflight;
