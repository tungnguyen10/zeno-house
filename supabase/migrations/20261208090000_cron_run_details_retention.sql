-- cron.job_run_details grows without bound (one row per cron run, several jobs run every
-- minute) and had reached ~240 MB. Keep three days of wake-up history for diagnostics.
begin;

do $$
declare
  existing_job record;
begin
  for existing_job in
    select jobid
      from cron.job
     where jobname = 'cron-run-details-retention'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;
end;
$$;

-- 20:00 UTC = 03:00 Asia/Ho_Chi_Minh, after the other nightly retention jobs.
select cron.schedule(
  'cron-run-details-retention',
  '0 20 * * *',
  $job$delete from cron.job_run_details where end_time < now() - interval '3 days'$job$
);

commit;
