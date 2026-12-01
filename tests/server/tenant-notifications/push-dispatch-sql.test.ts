import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => {
  try {
    return readFileSync(resolve(process.cwd(), path), 'utf8')
  }
  catch {
    return ''
  }
}

const sql = read('supabase/migrations/20261203090000_tenant_push_dispatch.sql')
const verification = read('supabase/verification/tenant_push_dispatch.sql')

function functionBody(name: string): string {
  const start = sql.indexOf(`create or replace function public.${name}(`)
  if (start < 0) return ''
  const bodyStart = sql.indexOf('$$', start)
  const bodyEnd = sql.indexOf('$$', bodyStart + 2)
  return sql.slice(start, bodyEnd + 2)
}

function cronCommand(job: string): string {
  const start = sql.indexOf(`'${job}'`, sql.indexOf('select cron.schedule('))
  if (start < 0) return ''
  const commandStart = sql.indexOf('$job$', start)
  const commandEnd = sql.indexOf('$job$', commandStart + 5)
  return sql.slice(commandStart, commandEnd + 5)
}

describe('tenant push dispatch migration', () => {
  it('runs in one bounded transaction and reloads the PostgREST schema', () => {
    expect(sql).toMatch(/^begin;/m)
    expect(sql).toMatch(/set local lock_timeout = '5s';/)
    expect(sql).toMatch(/set local statement_timeout = '60s';/)
    expect(sql).toMatch(/create extension if not exists pg_net;/)
    expect(sql).toMatch(/create extension if not exists pg_cron;/)
    expect(sql).toMatch(/notify pgrst, 'reload schema';\s*commit;\s*$/)
  })

  it('stamps push_enabled_at with database time when push flips on and clears it when off', () => {
    expect(sql).toMatch(/alter table public\.building_tenant_notification_settings\s+add column push_enabled_at timestamptz null;/)
    const stamp = functionBody('stamp_tenant_push_enabled_at')
    expect(stamp).toMatch(/new\.push_enabled and \(tg_op = 'INSERT' or not old\.push_enabled\)/)
    expect(stamp).toMatch(/new\.push_enabled_at := pg_catalog\.now\(\);/)
    expect(stamp).toMatch(/elsif not new\.push_enabled then\s+new\.push_enabled_at := null;/)
    expect(stamp).toMatch(/new\.push_enabled_at := old\.push_enabled_at;/)
    expect(sql).toMatch(/before insert or update on public\.building_tenant_notification_settings\s+for each row execute function public\.stamp_tenant_push_enabled_at\(\)/)
    // Backfill runs before the trigger pins the column.
    expect(sql.indexOf('set push_enabled_at = pg_catalog.now()')).toBeGreaterThan(-1)
    expect(sql.indexOf('set push_enabled_at = pg_catalog.now()'))
      .toBeLessThan(sql.indexOf('create trigger building_tenant_notification_settings_stamp_push_enabled_at'))
  })

  it('fans out idempotently only to bindings eligible at event time, after push was enabled, within 24 hours', () => {
    const fanOut = functionBody('fan_out_tenant_push_notifications')
    expect(fanOut).toMatch(/notification\.push_fanout_state = 'pending'/)
    expect(fanOut).toMatch(/for update of notification skip locked/)
    // Buildings with push off are left pending (not selected) until 24 h old.
    expect(fanOut).toMatch(/coalesce\(setting\.push_enabled, false\)\s+or notification\.created_at < pg_catalog\.now\(\) - interval '24 hours'/)
    expect(fanOut).toMatch(/v_row\.created_at < pg_catalog\.now\(\) - interval '24 hours'/)
    // No catch-up: events older than the enable instant are skipped.
    expect(fanOut).toMatch(/v_row\.push_enabled_at is null or v_row\.created_at < v_row\.push_enabled_at/)
    expect(fanOut).toMatch(/v_state := 'skipped'/)
    expect(fanOut).toMatch(/v_state := 'done'/)
    expect(fanOut).toMatch(/recipient\.skip_reason is null/)
    expect(fanOut).toMatch(/recipient\.read_at is null/)
    expect(fanOut).toMatch(/subscription\.status = 'active'/)
    expect(fanOut).toMatch(/subscription\.eligible_from <= v_row\.created_at/)
    expect(fanOut).toMatch(/subscription\.binding_version/)
    expect(fanOut).toMatch(/on conflict \(recipient_id, subscription_id, binding_version\) do nothing/)
    expect(fanOut).toMatch(/set push_fanout_state = v_state,\s+push_fanout_checkpoint = pg_catalog\.now\(\)/)
    expect(fanOut).not.toMatch(/subscription\.created_at/)
  })

  it('claims due jobs and expired leases with SKIP LOCKED and counts the attempt', () => {
    const claim = functionBody('claim_tenant_push_deliveries')
    expect(claim).toMatch(/claim_tenant_push_deliveries\(\s*p_worker text,\s*p_limit integer,\s*p_lease_seconds integer\s*\)/)
    expect(claim).toMatch(/delivery\.status = 'queued' and delivery\.next_attempt_at <= pg_catalog\.now\(\)/)
    expect(claim).toMatch(/delivery\.status = 'processing' and delivery\.lease_expires_at <= pg_catalog\.now\(\)/)
    expect(claim).toMatch(/delivery\.attempt_count < 5/)
    expect(claim).toMatch(/delivery\.created_at >= pg_catalog\.now\(\) - interval '24 hours'/)
    expect(claim).toMatch(/for update of delivery skip locked/)
    expect(claim).toMatch(/attempt_count = delivery\.attempt_count \+ 1/)
    expect(claim).toMatch(/locked_by = p_worker/)
    expect(claim).toMatch(/lease_expires_at = pg_catalog\.now\(\) \+ pg_catalog\.make_interval\(secs => p_lease_seconds\)/)
    expect(claim).toMatch(/subscription\.endpoint/)
    expect(claim).toMatch(/subscription\.p256dh/)
    expect(claim).toMatch(/subscription\.auth_secret/)
    expect(claim).toMatch(/recipient\.notification_id/)
  })

  it('bounds delivery age by the event time as well as the delivery time', () => {
    const claim = functionBody('claim_tenant_push_deliveries')
    const due = claim.slice(claim.indexOf('with due as'), claim.indexOf('claimed as'))
    expect(due).toMatch(/event\.created_at >= pg_catalog\.now\(\) - interval '24 hours'/)
    expect(claim).toMatch(/notification_created_at timestamptz/)
    expect(claim).toMatch(/notification\.created_at/)

    const check = functionBody('tenant_push_delivery_send_checks')
    expect(check).toMatch(/notification\.created_at < pg_catalog\.now\(\) - interval '24 hours' then 'event_too_old'/)

    const stale = functionBody('expire_stale_tenant_push_work')
    expect(stale).toMatch(/set status = 'skipped',\s+last_error_code = 'event_too_old'/)
    expect(stale).toMatch(/event\.created_at < pg_catalog\.now\(\) - interval '24 hours'/)

    const hasWork = functionBody('tenant_push_dispatch_has_work')
    expect(hasWork).toMatch(/event\.created_at >= pg_catalog\.now\(\) - interval '24 hours'/)
  })

  it('rechecks binding, account health, visibility and invoice access right before sending', () => {
    const check = functionBody('tenant_push_delivery_send_checks')
    expect(check).toMatch(/security definer/)
    expect(check).toMatch(/subscription\.status <> 'active' then 'subscription_inactive'/)
    expect(check).toMatch(/subscription\.binding_version <> delivery\.binding_version/)
    expect(check).toMatch(/subscription\.tenant_id <> recipient\.tenant_id/)
    expect(check).toMatch(/recipient\.skip_reason is not null then 'recipient_hidden'/)
    expect(check).toMatch(/recipient\.read_at is not null then 'already_read'/)
    expect(check).toMatch(/'building_push_disabled'/)
    expect(check).toMatch(/link\.auth_user_id = subscription\.auth_user_id/)
    expect(check).toMatch(/link\.status = 'active'/)
    expect(check).toMatch(/auth_user\.deleted_at is null/)
    expect(check).toMatch(/auth_user\.raw_app_meta_data ->> 'role' = 'tenant'/)
    expect(check).toMatch(/'account_inactive'/)
    expect(check).toMatch(/public\.tenant_can_read_invoice\(\s*recipient\.tenant_id,\s*notification\.invoice_id,/)
    expect(check).toMatch(/at time zone 'Asia\/Ho_Chi_Minh'/)
    expect(check).toMatch(/'not_authorized'/)
  })

  it('expires stale work in SQL and only wakes Nitro when indexed queries find work', () => {
    const stale = functionBody('expire_stale_tenant_push_work')
    expect(stale).toMatch(/push_fanout_state = 'skipped'/)
    expect(stale).toMatch(/notification\.created_at < pg_catalog\.now\(\) - interval '24 hours'/)
    expect(stale).toMatch(/last_error_code = 'max_age'/)
    expect(stale).toMatch(/last_error_code = 'max_attempts'/)

    const hasWork = functionBody('tenant_push_dispatch_has_work')
    expect(hasWork).toMatch(/notification\.push_fanout_state = 'pending'/)
    expect(hasWork).toMatch(/setting\.push_enabled/)
    expect(hasWork).toMatch(/notification\.created_at >= setting\.push_enabled_at/)
    expect(hasWork).toMatch(/delivery\.status = 'queued'\s+and delivery\.next_attempt_at <= pg_catalog\.now\(\)/)
    expect(hasWork).toMatch(/delivery\.status = 'processing'\s+and delivery\.lease_expires_at <= pg_catalog\.now\(\)/)
    expect(hasWork).not.toMatch(/net\.http_post/)

    const tick = functionBody('tenant_push_dispatch_tick')
    expect(tick).toMatch(/perform public\.expire_stale_tenant_push_work\(\);/)
    const gate = tick.indexOf('if not public.tenant_push_dispatch_has_work() then')
    const post = tick.indexOf('net.http_post(')
    expect(gate).toBeGreaterThan(-1)
    expect(post).toBeGreaterThan(gate)
    expect(tick.slice(gate, post)).toMatch(/return false;/)
    expect(tick).toMatch(/vault\.decrypted_secrets/)
    expect(tick).toMatch(/'nitro_scheduler_base_url'/)
    expect(tick).toMatch(/'tenant_notifications_dispatch_secret'/)
    expect(tick).toMatch(/'\/api\/internal\/tenant-notifications\/dispatch'/)
    expect(tick).toMatch(/'x-tenant-notifications-dispatch-secret'/)
  })

  it('schedules the dispatch tick every minute, idempotently, without embedded credentials', () => {
    expect(sql).toMatch(/where jobname = 'tenant-notifications-dispatch'[\s\S]*?perform cron\.unschedule/)
    expect(sql).toMatch(/select cron\.schedule\(\s*'tenant-notifications-dispatch',\s*'\* \* \* \* \*'/)
    expect(cronCommand('tenant-notifications-dispatch')).toMatch(/select public\.tenant_push_dispatch_tick\(\);/)
    expect(cronCommand('tenant-notifications-dispatch')).not.toMatch(/http/)
    expect(sql).not.toMatch(/https?:\/\//)
    expect(sql).not.toMatch(/[a-f0-9]{40,}/i)
    expect(sql).not.toContain('insert into cron.job')
  })

  it('keeps every new function server-only', () => {
    for (const signature of [
      'fan_out_tenant_push_notifications(integer)',
      'claim_tenant_push_deliveries(text, integer, integer)',
      'tenant_push_delivery_send_checks(uuid[])',
      'expire_stale_tenant_push_work()',
      'tenant_push_dispatch_has_work()',
    ]) {
      expect(sql).toContain(`revoke all on function public.${signature} from public, anon, authenticated;`)
      expect(sql).toContain(`grant execute on function public.${signature} to service_role;`)
    }
    // The tick reads Vault: only the cron owner may run it.
    expect(sql).toContain('revoke all on function public.tenant_push_dispatch_tick() from public, anon, authenticated, service_role;')
    expect(sql).not.toContain('grant execute on function public.tenant_push_dispatch_tick()')
    for (const name of ['fan_out_tenant_push_notifications', 'claim_tenant_push_deliveries', 'tenant_push_delivery_send_checks', 'tenant_push_dispatch_tick']) {
      expect(functionBody(name)).toMatch(/set search_path = ''/)
    }
  })
})

describe('tenant push dispatch verification script', () => {
  it('checks schema, privileges, cron gating and behavior inside a rolled-back transaction', () => {
    expect(verification).toMatch(/^begin;/m)
    expect(verification).toMatch(/rollback;\s*$/)
    expect(verification).not.toMatch(/\bcommit;/)
    expect(verification).toContain('tenant-notifications-dispatch')
    expect(verification).toContain('tenant_push_dispatch_has_work')
    expect(verification).toContain('fan_out_tenant_push_notifications')
    expect(verification).toContain('claim_tenant_push_deliveries')
    expect(verification).toContain('tenant_push_delivery_send_checks')
    expect(verification).toContain('push_enabled_at')
    // A→B→A: an old event never reaches the rebound device.
    expect(verification).toMatch(/TENANT_PUSH_FANOUT_OLD_BINDING/)
    expect(verification).toMatch(/TENANT_PUSH_FANOUT_NOT_IDEMPOTENT/)
    expect(verification).toMatch(/TENANT_PUSH_CHECK_/)
    expect(verification).toMatch(/TENANT_PUSH_CHECK_EVENT_AGE/)
  })
})
