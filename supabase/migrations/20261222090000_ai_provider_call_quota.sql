-- PR 07 (MM-05A) Task 37, MM-G07 (design §13.7 "Quota theo lần gọi"): per-call provider quota.
-- FILE ONLY in PR 07: do not apply, no `db push`, no database.types.ts regeneration until the owner rolls it out
-- (after R-019, 20261220150000). Code calls these functions through untyped `rpc` only when NUXT_AI_READ_PILOT=true;
-- while they are missing (PGRST202 / 42883 / 42P01) the pilot closes the LLM path and deterministic answers keep
-- working, so applying this file before or after the deploy is safe in either order.
--
-- Why: the old acquire_ai_provider_request counts one slot per chat turn, but one turn can send several HTTP
-- requests (retries, fallback, tool rounds). The pilot reserves one row per outbound HTTP request instead and does
-- not call acquire_ai_provider_request (no double count); record_ai_provider_outcome still drives the circuit.
--
-- What:
--   * table public.ai_provider_calls: one row per outbound provider request; every outcome counts toward quota.
--   * reserve_ai_provider_call: takes one fixed transaction advisory lock, checks the circuit of p_provider in
--     public.ai_provider_circuits, counts ALL rows (every provider, MM-G07 limits are system-wide) in the UTC day and
--     the last 60 seconds, and the subject's rows (every provider) in the UTC day, and inserts a `reserved` row only
--     when all three have room. The provider is still recorded on the row; only the circuit is per provider.
--     Clock: p_now defaults to null, which means clock_timestamp() read right after the advisory lock (DB clock, in
--     lock order); callers must NOT pass it (it exists only for the rollback fixture), so app-instance clock skew
--     cannot move the windows. The minute window has no upper bound.
--     p_cooldown_seconds (default 60, matches NUXT_AI_CIRCUIT_COOLDOWN_MS) decides when an open circuit allows one
--     half-open probe (30 s lease), like acquire_ai_provider_request.
--   * complete_ai_provider_call: moves a `reserved` row to succeeded/failed/aborted once.
--   * cleanup_ai_provider_calls: deletes up to p_limit rows older than 35 days.
-- No existing table is altered or dropped. Concurrency between sessions is serialized by the advisory lock; the
-- live two-session check is PENDING (a single-session fixture cannot prove it).
--
-- Rollback (after setting NUXT_AI_READ_PILOT=false):
--   drop function if exists public.cleanup_ai_provider_calls(integer);
--   drop function if exists public.complete_ai_provider_call(uuid, text, integer);
--   drop function if exists public.reserve_ai_provider_call(text, text, text, text, integer, integer, integer, timestamptz, integer);
--   drop table if exists public.ai_provider_calls;
-- Fixture: supabase/tests/mm07-ai-provider-call-quota.sql (rollback-only).
begin;
set local lock_timeout = '5s';

create table if not exists public.ai_provider_calls (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (char_length(provider) between 1 and 120),
  model text not null check (char_length(model) between 1 and 200),
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  request_id text check (request_id is null or char_length(request_id) between 1 and 200),
  reserved_at timestamptz not null default now(),
  outcome text not null default 'reserved' check (outcome in ('reserved', 'succeeded', 'failed', 'aborted')),
  http_status integer check (http_status is null or http_status between 100 and 599),
  completed_at timestamptz
);

create index if not exists ai_provider_calls_reserved_at_idx on public.ai_provider_calls (reserved_at);
create index if not exists ai_provider_calls_subject_reserved_at_idx on public.ai_provider_calls (subject_hash, reserved_at);

alter table public.ai_provider_calls enable row level security;

revoke all on table public.ai_provider_calls from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_provider_calls to service_role;

create or replace function public.reserve_ai_provider_call(
  p_provider text,
  p_model text,
  p_subject_hash text,
  p_request_id text,
  p_daily_limit integer,
  p_minute_limit integer,
  p_user_daily_limit integer,
  p_now timestamptz default null,
  p_cooldown_seconds integer default 60
)
returns table (allowed boolean, reason text, retry_after_seconds integer, reservation_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_circuit public.ai_provider_circuits%rowtype;
  v_half_open boolean := false;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_until_tomorrow integer;
  v_count integer;
  v_oldest timestamptz;
  v_id uuid;
  v_now timestamptz;
begin
  if char_length(coalesce(p_provider, '')) not between 1 and 120
     or char_length(coalesce(p_model, '')) not between 1 and 200
     or coalesce(p_subject_hash, '') !~ '^[0-9a-f]{64}$'
     or (p_request_id is not null and char_length(p_request_id) not between 1 and 200)
     or p_daily_limit is null or p_daily_limit < 1
     or p_minute_limit is null or p_minute_limit < 1
     or p_user_daily_limit is null or p_user_daily_limit < 1
     or p_cooldown_seconds is null or p_cooldown_seconds < 1 then
    raise exception 'AI_PROVIDER_CALL_INPUT_INVALID' using errcode = 'P0001';
  end if;

  -- One fixed key: every reservation (all providers, all subjects) is serialized for the rest of the transaction.
  perform pg_advisory_xact_lock(hashtextextended('public.ai_provider_calls', 0));
  -- Read the clock after the lock (R1-a): rows are stamped in the order they were serialized. p_now pins it only
  -- for the rollback fixture; application code never passes it.
  v_now := coalesce(p_now, clock_timestamp());

  select * into v_circuit
    from public.ai_provider_circuits c
   where c.provider = p_provider
   for update;

  if found and v_circuit.opened_at is not null then
    if v_now < v_circuit.opened_at + make_interval(secs => p_cooldown_seconds) then
      return query select false, 'circuit_open'::text,
        greatest(ceil(extract(epoch from (v_circuit.opened_at + make_interval(secs => p_cooldown_seconds) - v_now)))::integer, 1),
        null::uuid;
      return;
    end if;
    if v_circuit.probe_lease_until is not null and v_circuit.probe_lease_until > v_now then
      return query select false, 'circuit_open'::text,
        greatest(ceil(extract(epoch from (v_circuit.probe_lease_until - v_now)))::integer, 1),
        null::uuid;
      return;
    end if;
    v_half_open := true;
  end if;

  v_day_start := date_trunc('day', v_now at time zone 'UTC') at time zone 'UTC';
  v_day_end := v_day_start + interval '1 day';
  v_until_tomorrow := greatest(ceil(extract(epoch from (v_day_end - v_now)))::integer, 1);

  -- System-wide counts (no provider filter). Every outcome counts: failed and aborted requests still spent quota.
  select count(*) into v_count
    from public.ai_provider_calls pc
   where pc.reserved_at >= v_day_start and pc.reserved_at < v_day_end;
  if v_count >= p_daily_limit then
    return query select false, 'daily_quota'::text, v_until_tomorrow, null::uuid;
    return;
  end if;

  select count(*), min(pc.reserved_at) into v_count, v_oldest
    from public.ai_provider_calls pc
   where pc.reserved_at > v_now - interval '60 seconds';
  if v_count >= p_minute_limit then
    return query select false, 'minute_quota'::text,
      greatest(ceil(extract(epoch from (v_oldest + interval '60 seconds' - v_now)))::integer, 1),
      null::uuid;
    return;
  end if;

  select count(*) into v_count
    from public.ai_provider_calls pc
   where pc.subject_hash = p_subject_hash
     and pc.reserved_at >= v_day_start and pc.reserved_at < v_day_end;
  if v_count >= p_user_daily_limit then
    return query select false, 'user_daily_quota'::text, v_until_tomorrow, null::uuid;
    return;
  end if;

  if v_half_open then
    update public.ai_provider_circuits c
       set probe_lease_until = v_now + interval '30 seconds', updated_at = v_now
     where c.provider = p_provider;
  end if;

  insert into public.ai_provider_calls (provider, model, subject_hash, request_id, reserved_at)
  values (p_provider, p_model, p_subject_hash, p_request_id, v_now)
  returning id into v_id;

  return query select true, null::text, 0, v_id;
end;
$$;

create or replace function public.complete_ai_provider_call(
  p_reservation_id uuid,
  p_outcome text,
  p_http_status integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_updated integer;
begin
  if p_reservation_id is null
     or coalesce(p_outcome, '') not in ('succeeded', 'failed', 'aborted')
     or (p_http_status is not null and p_http_status not between 100 and 599) then
    raise exception 'AI_PROVIDER_CALL_INPUT_INVALID' using errcode = 'P0001';
  end if;

  update public.ai_provider_calls pc
     set outcome = p_outcome, http_status = p_http_status, completed_at = clock_timestamp()
   where pc.id = p_reservation_id
     and pc.outcome = 'reserved';
  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

create or replace function public.cleanup_ai_provider_calls(p_limit integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  if p_limit is null or p_limit not between 1 and 10000 then
    raise exception 'AI_PROVIDER_CALL_INPUT_INVALID' using errcode = 'P0001';
  end if;

  delete from public.ai_provider_calls pc
   where pc.id in (
     select stale.id from public.ai_provider_calls stale
      where stale.reserved_at < clock_timestamp() - interval '35 days'
      order by stale.reserved_at
      limit p_limit
   );
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.reserve_ai_provider_call(text, text, text, text, integer, integer, integer, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.complete_ai_provider_call(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.cleanup_ai_provider_calls(integer) from public, anon, authenticated;
grant execute on function public.reserve_ai_provider_call(text, text, text, text, integer, integer, integer, timestamptz, integer) to service_role;
grant execute on function public.complete_ai_provider_call(uuid, text, integer) to service_role;
grant execute on function public.cleanup_ai_provider_calls(integer) to service_role;

commit;
