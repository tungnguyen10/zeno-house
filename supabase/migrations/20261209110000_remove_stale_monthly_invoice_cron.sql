-- S7: remove the stale send-monthly-invoices job. It posts to /api/cron/send-invoices,
-- which does not exist (404 every month). Invoice email delivery is handled by
-- invoice-email-dispatch-every-minute and is not affected.
-- Rollback (recreates the previous job exactly):
--   select cron.schedule('send-monthly-invoices', '0 1 1 * *', $job$
--     select net.http_post(
--       url := (select decrypted_secret from vault.decrypted_secrets where name = 'nitro_scheduler_base_url') || '/api/cron/send-invoices',
--       headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
--         (select decrypted_secret from vault.decrypted_secrets where name = 'invoice_email_dispatch_secret')),
--       body := '{}'::jsonb);
--   $job$);
begin;
set local lock_timeout = '5s';

do $$
begin
  if exists (select 1 from cron.job where jobname = 'send-monthly-invoices') then
    perform cron.unschedule('send-monthly-invoices');
  end if;
end;
$$;

commit;
