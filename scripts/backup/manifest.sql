-- Backup manifest: exact row counts for every table in `public` and `auth`, key money sums and
-- production object counts and byte sums for the six backed-up Storage buckets.
-- Read-only; prints one JSON value. Run with:
--   psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -v SHOW_CONTEXT=never -f manifest.sql
-- auth.schema_migrations is skipped: the dump excludes it and each GoTrue version fills its own.
-- digests: md5 over every row's text form (rows ordered by id) for the money tables, so a changed row
-- with an unchanged count is caught; auth.users uses only id, email and raw_app_meta_data (never secrets).
-- Amounts are text so no precision is lost. Never print this output in CI logs (public repo).
begin transaction read only;
set local timezone = 'UTC';

select json_build_object(
  'counts', (
    select coalesce(json_object_agg(
      t.table_schema || '.' || t.table_name,
      (xpath('/row/c/text()', query_to_xml(
        format('select count(*) as c from %I.%I', t.table_schema, t.table_name), false, true, ''
      )))[1]::text::bigint
      order by t.table_schema, t.table_name
    ), '{}'::json)
    from information_schema.tables t
    where t.table_schema in ('public', 'auth')
      and t.table_type = 'BASE TABLE'
      and not (t.table_schema = 'auth' and t.table_name = 'schema_migrations')
  ),
  'sums', (
    select coalesce(json_object_agg(s.k, s.v order by s.k), '{}'::json)
    from (
      select 'invoices.total_amount' as k, coalesce(sum(total_amount), 0)::text as v from public.invoices
      union all
      select 'invoices.paid_amount', coalesce(sum(paid_amount), 0)::text from public.invoices
      union all
      select 'contract_payments.amount:' || payment_type, coalesce(sum(amount), 0)::text
      from public.contract_payments
      group by payment_type
    ) s
  ),
  'digests', json_build_object(
    'public.invoices', (select md5(coalesce(string_agg(md5(t::text), '' order by t.id), '')) from public.invoices t),
    'public.invoice_payments', (select md5(coalesce(string_agg(md5(t::text), '' order by t.id), '')) from public.invoice_payments t),
    'public.contract_payments', (select md5(coalesce(string_agg(md5(t::text), '' order by t.id), '')) from public.contract_payments t),
    'public.contracts', (select md5(coalesce(string_agg(md5(t::text), '' order by t.id), '')) from public.contracts t),
    'public.tenants', (select md5(coalesce(string_agg(md5(t::text), '' order by t.id), '')) from public.tenants t),
    'auth.users', (select md5(coalesce(string_agg(md5(row(u.id, u.email, u.raw_app_meta_data)::text), '' order by u.id), '')) from auth.users u)
  ),
  'objects', (
    select coalesce(json_object_agg(o.bucket_id, o.n order by o.bucket_id), '{}'::json)
    from (
      select bucket_id, count(*) as n
      from storage.objects
      where bucket_id in ('building-invoice-assets', 'contract-documents', 'expense-receipts', 'tenant-documents', 'tenant-id-images', 'user-avatars')
      group by bucket_id
    ) o
  ),
  'objectBytes', (
    select coalesce(json_object_agg(o.bucket_id, o.b order by o.bucket_id), '{}'::json)
    from (
      select bucket_id, sum(coalesce((metadata->>'size')::bigint, 0)) as b
      from storage.objects
      where bucket_id in ('building-invoice-assets', 'contract-documents', 'expense-receipts', 'tenant-documents', 'tenant-id-images', 'user-avatars')
      group by bucket_id
    ) o
  )
);

rollback;
