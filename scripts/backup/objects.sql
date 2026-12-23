-- Production object counts and byte sums for the backed-up Storage buckets, read again after the copy.
-- Read-only; prints one JSON value. Run with:
--   psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -v SHOW_CONTEXT=never -f objects.sql
-- Never print this output in CI logs (public repo).
begin transaction read only;

select json_build_object(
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
