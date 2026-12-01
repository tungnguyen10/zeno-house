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

const sql = read('supabase/migrations/20261202090000_tenant_push_subscriptions.sql')
const verification = read('supabase/verification/tenant_push_subscriptions.sql')

function tableBody(name: string): string {
  const start = sql.indexOf(`create table public.${name} (`)
  if (start < 0) return ''
  return sql.slice(start, sql.indexOf('\n);', start) + 3)
}

function functionBody(name: string): string {
  const start = sql.indexOf(`create or replace function public.${name}(`)
  if (start < 0) return ''
  const bodyStart = sql.indexOf('$$', start)
  const bodyEnd = sql.indexOf('$$', bodyStart + 2)
  return sql.slice(start, bodyEnd + 2)
}

describe('tenant push subscriptions migration', () => {
  it('runs in one bounded transaction and reloads the PostgREST schema', () => {
    expect(sql).toMatch(/^begin;/m)
    expect(sql).toMatch(/set local lock_timeout = '5s';/)
    expect(sql).toMatch(/set local statement_timeout = '60s';/)
    expect(sql).toMatch(/notify pgrst, 'reload schema';\s*commit;\s*$/)
  })

  it('binds one installation endpoint to one server-resolved account at a time', () => {
    const table = tableBody('tenant_push_subscriptions')
    expect(table).toMatch(/id uuid primary key default gen_random_uuid\(\)/)
    expect(table).toMatch(/auth_user_id uuid not null references auth\.users\(id\) on delete cascade/)
    expect(table).toMatch(/tenant_id uuid not null references public\.tenants\(id\) on delete cascade/)
    expect(table).toMatch(/endpoint text not null/)
    expect(table).toMatch(/p256dh text not null/)
    expect(table).toMatch(/auth_secret text not null/)
    expect(table).toMatch(/user_agent text null/)
    expect(table).toMatch(/binding_version integer not null default 1/)
    expect(table).toMatch(/eligible_from timestamptz not null default now\(\)/)
    expect(table).toMatch(/status text not null default 'active' check \(status in \('active', 'disabled', 'expired'\)\)/)
    expect(table).toMatch(/disabled_reason text null/)
    expect(table).toMatch(/last_success_at timestamptz null/)
    expect(table).toMatch(/created_at timestamptz not null default now\(\)/)
    expect(table).toMatch(/updated_at timestamptz not null default now\(\)/)
    expect(table).toMatch(/unique \(endpoint\)/)
    expect(sql).toMatch(/on public\.tenant_push_subscriptions \(tenant_id\)\s+where status = 'active';/)
    expect(sql).toMatch(/before update on public\.tenant_push_subscriptions\s+for each row execute function public\.set_updated_at\(\)/)
  })

  it('stamps eligible_from with database time on insert and on every binding version change', () => {
    const stamp = functionBody('stamp_tenant_push_subscription_eligibility')
    expect(stamp).toMatch(/returns trigger/)
    expect(stamp).toMatch(/set search_path = ''/)
    expect(stamp).toMatch(/tg_op = 'INSERT' or new\.binding_version is distinct from old\.binding_version/)
    expect(stamp).toMatch(/new\.eligible_from := pg_catalog\.now\(\);/)
    expect(stamp).toMatch(/else\s+new\.eligible_from := old\.eligible_from;/)
    expect(sql).toMatch(/before insert or update on public\.tenant_push_subscriptions\s+for each row execute function public\.stamp_tenant_push_subscription_eligibility\(\);/)
    expect(sql).toContain('revoke all on function public.stamp_tenant_push_subscription_eligibility() from public, anon, authenticated;')
  })

  it('queues one delivery per recipient, subscription and binding version with leases', () => {
    const table = tableBody('tenant_push_deliveries')
    expect(table).toMatch(/id uuid primary key default gen_random_uuid\(\)/)
    expect(table).toMatch(/recipient_id uuid not null references public\.tenant_notification_recipients\(id\) on delete cascade/)
    expect(table).toMatch(/subscription_id uuid not null references public\.tenant_push_subscriptions\(id\) on delete cascade/)
    expect(table).toMatch(/binding_version integer not null/)
    expect(table).toMatch(/status text not null default 'queued' check \(status in \('queued', 'processing', 'accepted', 'failed', 'expired', 'skipped'\)\)/)
    expect(table).toMatch(/attempt_count integer not null default 0/)
    for (const column of ['next_attempt_at timestamptz null', 'lease_expires_at timestamptz null', 'locked_by text null', 'last_error_code text null', 'accepted_at timestamptz null']) {
      expect(table).toContain(column)
    }
    expect(table).toMatch(/unique \(recipient_id, subscription_id, binding_version\)/)
    expect(sql).toMatch(/on public\.tenant_push_deliveries \(next_attempt_at\)\s+where status = 'queued';/)
    expect(sql).toMatch(/on public\.tenant_push_deliveries \(lease_expires_at\)\s+where status = 'processing';/)
    expect(sql).toMatch(/on public\.tenant_push_deliveries \(subscription_id\);/)
    expect(sql).toMatch(/on public\.tenant_push_deliveries \(created_at\);/)
    expect(sql).toMatch(/before update on public\.tenant_push_deliveries\s+for each row execute function public\.set_updated_at\(\)/)
  })

  it('adds fan-out checkpoint state to notifications and a separate per-building push flag', () => {
    expect(sql).toMatch(/alter table public\.tenant_notifications\s+add column push_fanout_state text not null default 'pending'\s+check \(push_fanout_state in \('pending', 'done', 'skipped'\)\),\s+add column push_fanout_checkpoint timestamptz null;/)
    expect(sql).toMatch(/update public\.tenant_notifications\s+set push_fanout_state = 'skipped'\s+where push_fanout_state = 'pending';/)
    expect(sql).toMatch(/on public\.tenant_notifications \(created_at\)\s+where push_fanout_state = 'pending';/)
    expect(sql).toMatch(/alter table public\.building_tenant_notification_settings\s+add column push_enabled boolean not null default false;/)
    expect(sql).not.toMatch(/^\s*(drop table|alter table [^;]* drop column)/im)
  })

  it('keeps subscriptions and deliveries private to service_role', () => {
    for (const table of ['tenant_push_subscriptions', 'tenant_push_deliveries']) {
      expect(sql).toContain(`alter table public.${table} enable row level security;`)
      expect(sql).toContain(`revoke all on table public.${table} from public, anon, authenticated;`)
      expect(sql).toContain(`grant select, insert, update, delete on table public.${table} to service_role;`)
    }
    expect(sql).not.toMatch(/create policy/i)
  })

  it('schedules an idempotent pure SQL daily purge of 90-day-old deliveries in batches', () => {
    const purge = functionBody('purge_expired_tenant_push_deliveries')
    expect(purge).toMatch(/interval '90 days'/)
    expect(purge).toMatch(/limit p_batch_size/)
    expect(purge).toMatch(/exit when v_deleted < p_batch_size;/)
    expect(purge).toMatch(/set search_path = ''/)
    expect(sql).toContain('revoke all on function public.purge_expired_tenant_push_deliveries(integer, integer) from public, anon, authenticated;')
    expect(sql).toContain('grant execute on function public.purge_expired_tenant_push_deliveries(integer, integer) to service_role;')
    expect(sql).toMatch(/where jobname = 'tenant-push-deliveries-retention'[\s\S]*cron\.unschedule/)
    expect(sql).toMatch(/cron\.schedule\(\s*'tenant-push-deliveries-retention',\s*'45 19 \* \* \*',\s*\$job\$select public\.purge_expired_tenant_push_deliveries\(\);\$job\$\s*\)/)
    expect(sql).not.toMatch(/net\.http_post|pg_net/)
  })

  it('ships a read-only verification script with rolled-back behavioral checks', () => {
    expect(verification).toMatch(/^begin;/m)
    expect(verification).toMatch(/^rollback;/m)
    expect(verification).not.toMatch(/^commit;/m)
    expect(verification).toContain('tenant-push-deliveries-retention')
    expect(verification).toContain('relrowsecurity')
    expect(verification).toContain('push_fanout_state')
    expect(verification).toContain('push_enabled')
    expect(verification).toContain('binding_version')
    expect(verification).toContain('eligible_from')
    expect(verification).toContain('raise exception')
  })
})
