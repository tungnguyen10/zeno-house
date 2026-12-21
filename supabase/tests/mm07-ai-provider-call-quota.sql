-- MM-07 (PR 07 Task 37, MM-G07) per-call provider quota fixture. Run in ONE transaction after the body of
-- 20261222090000_ai_provider_call_quota.sql (without its transaction statements), as service_role or postgres;
-- this file ends with ROLLBACK. Requires public.ai_provider_circuits (20260802080015). Every row is fictional and
-- created here. Quota counts are system-wide (every provider, MM-G07), so each CHECK runs on its own UTC day in 2099
-- (later than the previous CHECK, because the minute window has no upper bound); real rows (stamped with the DB clock)
-- never fall into those windows. Each CHECK still uses its own fake provider name for the per-provider circuit and
-- for row assertions. p_now is passed here ONLY to pin the clock (t0 = 2099-03-10 10:00:00 UTC); application code
-- never passes it and the function then reads the DB clock (clock_timestamp() after its lock).
--
-- Negative control: in reserve_ai_provider_call, count only rows that did not fail (add
-- `and pc.outcome <> 'failed'` to the UTC-day count). This file must then fail at CHECK 5
-- (the third reservation is allowed although two failed calls already used the daily limit of 2).
--
-- Concurrency note: two sessions reserving at the same moment cannot be checked inside one session. The fixed
-- pg_advisory_xact_lock in reserve_ai_provider_call is design evidence only; a live two-session check is PENDING.
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';

do $$
declare
  t0 constant timestamptz := '2099-03-10 10:00:00+00';
  run text := replace(gen_random_uuid()::text, '-', '');
  u1 constant text := encode(sha256(convert_to('mm07-fixture-user-1', 'UTF8')), 'hex');
  u2 constant text := encode(sha256(convert_to('mm07-fixture-user-2', 'UTF8')), 'hex');
  p text;
  d timestamptz;
  r record;
  rid uuid;
  rid2 uuid;
  n integer;
  done boolean;
begin
  -- CHECK 1: 15 reservations in the same minute are allowed; the 16th gets minute_quota and inserts no row,
  -- also for another provider (the minute limit is system-wide).
  p := 'mm07-p1-' || run;
  for i in 1..15 loop
    select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, 'req-' || i, 40, 15, 1000, p_now => t0);
    if not r.allowed or r.reservation_id is null then
      raise exception 'CHECK 1 FAILED: reservation % denied (%)', i, r.reason;
    end if;
  end loop;
  select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, 'req-16', 40, 15, 1000, p_now => t0);
  if r.allowed or r.reason is distinct from 'minute_quota' or r.retry_after_seconds < 1 or r.reservation_id is not null then
    raise exception 'CHECK 1 FAILED: 16th reservation %, %, %', r.allowed, r.reason, r.retry_after_seconds;
  end if;
  select count(*) into n from public.ai_provider_calls where provider = p;
  if n <> 15 then raise exception 'CHECK 1 FAILED: % rows after a denied reservation', n; end if;
  select * into r from public.reserve_ai_provider_call('mm07-p1b-' || run, 'fixture/model:free', u2, 'req-16b', 40, 15, 1000, p_now => t0);
  if r.allowed or r.reason is distinct from 'minute_quota' then
    raise exception 'CHECK 1 FAILED: another provider escaped the system-wide minute limit (%, %)', r.allowed, r.reason;
  end if;
  raise notice 'CHECK 1 ok';

  -- CHECK 2: 61 seconds later the minute window is free again.
  select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, 'req-17', 40, 15, 1000,
    p_now => t0 + interval '61 seconds');
  if not r.allowed or r.reason is not null then
    raise exception 'CHECK 2 FAILED: reservation after 61 s denied (%)', r.reason;
  end if;
  raise notice 'CHECK 2 ok';

  -- CHECK 3: the 41st reservation in the UTC day gets daily_quota, retry after UTC midnight (from 12:00, 12 h = 43200 s).
  p := 'mm07-p3-' || run;
  d := t0 + interval '1 day';
  for i in 1..40 loop
    select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, null, 40, 1000, 1000,
      p_now => d + make_interval(mins => i));
    if not r.allowed then raise exception 'CHECK 3 FAILED: reservation % denied (%)', i, r.reason; end if;
  end loop;
  select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, null, 40, 1000, 1000,
    p_now => d + interval '2 hours');
  if r.allowed or r.reason is distinct from 'daily_quota' or r.retry_after_seconds <> 43200 then
    raise exception 'CHECK 3 FAILED: 41st reservation %, %, %', r.allowed, r.reason, r.retry_after_seconds;
  end if;
  -- The next UTC day starts empty.
  select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, null, 40, 1000, 1000,
    p_now => '2099-03-12 00:00:01+00');
  if not r.allowed then raise exception 'CHECK 3 FAILED: next UTC day denied (%)', r.reason; end if;
  raise notice 'CHECK 3 ok';

  -- CHECK 4: user 1 runs out of user_daily_quota (limit 10); user 2 is still allowed.
  p := 'mm07-p4-' || run;
  d := t0 + interval '3 days';
  for i in 1..10 loop
    select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, null, 40, 1000, 10,
      p_now => d + make_interval(secs => i));
    if not r.allowed then raise exception 'CHECK 4 FAILED: user 1 reservation % denied (%)', i, r.reason; end if;
  end loop;
  select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, null, 40, 1000, 10,
    p_now => d + interval '20 seconds');
  if r.allowed or r.reason is distinct from 'user_daily_quota' or r.retry_after_seconds < 1 then
    raise exception 'CHECK 4 FAILED: user 1 11th reservation %, %', r.allowed, r.reason;
  end if;
  select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u2, null, 40, 1000, 10,
    p_now => d + interval '21 seconds');
  if not r.allowed then raise exception 'CHECK 4 FAILED: user 2 denied (%)', r.reason; end if;
  raise notice 'CHECK 4 ok';

  -- CHECK 5: failed calls still count toward the daily limit (negative control target).
  p := 'mm07-p5-' || run;
  d := t0 + interval '4 days';
  for i in 1..2 loop
    select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, null, 2, 1000, 1000,
      p_now => d + make_interval(secs => i));
    if not r.allowed then raise exception 'CHECK 5 FAILED: reservation % denied (%)', i, r.reason; end if;
    perform public.complete_ai_provider_call(r.reservation_id, 'failed', 500);
  end loop;
  select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, null, 2, 1000, 1000,
    p_now => d + interval '10 seconds');
  if r.allowed or r.reason is distinct from 'daily_quota' then
    raise exception 'CHECK 5 FAILED: failed calls were not counted (%, %)', r.allowed, r.reason;
  end if;
  raise notice 'CHECK 5 ok';

  -- CHECK 6: an open circuit denies with circuit_open and inserts no row; after the cooldown one probe is allowed.
  p := 'mm07-p6-' || run;
  d := t0 + interval '5 days';
  insert into public.ai_provider_circuits (provider, consecutive_failures, opened_at, updated_at)
  values (p, 5, d, d);
  select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, null, 40, 15, 10,
    p_now => d + interval '10 seconds', p_cooldown_seconds => 60);
  if r.allowed or r.reason is distinct from 'circuit_open' or r.retry_after_seconds <> 50 or r.reservation_id is not null then
    raise exception 'CHECK 6 FAILED: open circuit %, %, %', r.allowed, r.reason, r.retry_after_seconds;
  end if;
  select count(*) into n from public.ai_provider_calls where provider = p;
  if n <> 0 then raise exception 'CHECK 6 FAILED: % rows inserted while the circuit is open', n; end if;
  select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, null, 40, 15, 10,
    p_now => d + interval '61 seconds', p_cooldown_seconds => 60);
  if not r.allowed then raise exception 'CHECK 6 FAILED: half-open probe denied (%)', r.reason; end if;
  select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, null, 40, 15, 10,
    p_now => d + interval '62 seconds', p_cooldown_seconds => 60);
  if r.allowed or r.reason is distinct from 'circuit_open' then
    raise exception 'CHECK 6 FAILED: second probe allowed during the probe lease (%, %)', r.allowed, r.reason;
  end if;
  raise notice 'CHECK 6 ok';

  -- CHECK 7: complete_ai_provider_call sets outcome, http_status and completed_at once; bad input is rejected.
  p := 'mm07-p7-' || run;
  d := t0 + interval '6 days';
  select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, 'req-7', 40, 15, 10, p_now => d);
  rid := r.reservation_id;
  select * into r from public.reserve_ai_provider_call(p, 'fixture/model:free', u1, 'req-7b', 40, 15, 10, p_now => d);
  rid2 := r.reservation_id;
  done := public.complete_ai_provider_call(rid, 'succeeded', 200);
  if not done or not exists (
    select 1 from public.ai_provider_calls
     where id = rid and outcome = 'succeeded' and http_status = 200 and completed_at is not null
  ) then
    raise exception 'CHECK 7 FAILED: succeeded not recorded';
  end if;
  if public.complete_ai_provider_call(rid, 'failed', 500) then
    raise exception 'CHECK 7 FAILED: a completed call was completed twice';
  end if;
  perform public.complete_ai_provider_call(rid2, 'aborted', null);
  if not exists (select 1 from public.ai_provider_calls where id = rid2 and outcome = 'aborted' and http_status is null) then
    raise exception 'CHECK 7 FAILED: aborted not recorded';
  end if;
  begin
    perform public.complete_ai_provider_call(rid2, 'reserved', 200);
    raise exception 'CHECK 7 FAILED: outcome reserved accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'AI_PROVIDER_CALL_INPUT_INVALID' then raise; end if;
  end;
  begin
    perform public.reserve_ai_provider_call(p, 'fixture/model:free', 'not-a-hash', null, 40, 15, 10, p_now => d);
    raise exception 'CHECK 7 FAILED: invalid subject hash accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'AI_PROVIDER_CALL_INPUT_INVALID' then raise; end if;
  end;
  raise notice 'CHECK 7 ok';
end;
$$;

rollback;
