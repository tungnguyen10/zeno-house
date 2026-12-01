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

const sql = read('supabase/migrations/20261201090000_tenant_notifications_inbox.sql')
const verification = read('supabase/verification/tenant_notifications_inbox.sql')

function functionBody(name: string): string {
  const start = sql.indexOf(`create or replace function public.${name}(`)
  if (start < 0) return ''
  const bodyStart = sql.indexOf('$$', start)
  const bodyEnd = sql.indexOf('$$', bodyStart + 2)
  return sql.slice(start, bodyEnd + 2)
}

describe('tenant notifications inbox migration', () => {
  it('stores a per-building gate that defaults to disabled', () => {
    expect(sql).toMatch(/create table public\.building_tenant_notification_settings \(/)
    expect(sql).toMatch(/building_id uuid primary key references public\.buildings\(id\) on delete cascade/)
    expect(sql).toMatch(/invoice_notifications_enabled boolean not null default false/)
    expect(sql).toMatch(/before update on public\.building_tenant_notification_settings\s+for each row execute function public\.set_updated_at\(\)/)
  })

  it('creates immutable invoice notification events deduped per invoice id', () => {
    expect(sql).toMatch(/create table public\.tenant_notifications \(/)
    expect(sql).toMatch(/building_id uuid not null references public\.buildings\(id\)/)
    expect(sql).toMatch(/kind text not null check \(kind in \('invoice\.issued'\)\)/)
    expect(sql).toMatch(/invoice_id uuid null references public\.invoices\(id\) on delete cascade/)
    expect(sql).toMatch(/check \(kind <> 'invoice\.issued' or invoice_id is not null\)/)
    expect(sql).toMatch(/create unique index [a-z_]+\s+on public\.tenant_notifications \(invoice_id\)\s+where kind = 'invoice\.issued'/)
    expect(sql).not.toMatch(/tenant_notifications_set_updated_at/)
  })

  it('creates one inbox recipient per notification and tenant with independent read state', () => {
    expect(sql).toMatch(/create table public\.tenant_notification_recipients \(/)
    expect(sql).toMatch(/notification_id uuid not null references public\.tenant_notifications\(id\) on delete cascade/)
    expect(sql).toMatch(/tenant_id uuid not null references public\.tenants\(id\) on delete cascade/)
    expect(sql).toMatch(/skip_reason text null check \(skip_reason in \('no_portal_account', 'not_authorized'\)\)/)
    expect(sql).toMatch(/read_at timestamptz null/)
    expect(sql).toMatch(/unique \(notification_id, tenant_id\)/)
    expect(sql).toMatch(/check \(skip_reason is null or read_at is null\)/)
    expect(sql).toMatch(/on public\.tenant_notification_recipients \(tenant_id, created_at desc\)\s+where skip_reason is null;/)
    expect(sql).toMatch(/on public\.tenant_notification_recipients \(tenant_id\)\s+where skip_reason is null and read_at is null;/)
  })

  it('keeps all three tables private to service_role', () => {
    for (const table of ['building_tenant_notification_settings', 'tenant_notifications', 'tenant_notification_recipients']) {
      expect(sql).toContain(`alter table public.${table} enable row level security;`)
      expect(sql).toContain(`revoke all on table public.${table} from public, anon, authenticated;`)
      expect(sql).toMatch(new RegExp(`grant select, insert, update, delete on table public\\.${table} to service_role;`))
    }
    expect(sql).not.toMatch(/create policy/i)
  })

  it('defines the single invoice read rule mirroring resolveActive', () => {
    const scope = functionBody('tenant_invoice_scope_contract')
    expect(scope).toMatch(/returns uuid/)
    expect(scope).toMatch(/language sql\s+stable\s+security invoker\s+set search_path = ''/)
    expect(scope).toMatch(/contract\.tenant_id = p_tenant_id[\s\S]*contract\.status = 'active'[\s\S]*contract\.start_date <= p_as_of[\s\S]*contract\.end_date >= p_as_of/)
    expect(scope).toMatch(/occupant\.move_in_date <= p_as_of[\s\S]*occupant\.move_out_date is null/)
    expect(scope).toMatch(/order by occupant\.move_in_date desc\s+limit 1/)

    const canRead = functionBody('tenant_can_read_invoice')
    expect(canRead).toMatch(/returns boolean/)
    expect(canRead).toMatch(/language sql\s+stable\s+security invoker\s+set search_path = ''/)
    expect(canRead).toMatch(/invoice\.contract_id = scope\.contract_id/)
    expect(canRead).toMatch(/invoice\.tenant_id = p_tenant_id/)

    for (const signature of ['tenant_invoice_scope_contract(uuid, date)', 'tenant_can_read_invoice(uuid, uuid, date)', 'tenant_invoice_notification_candidates(uuid, date)']) {
      expect(sql).toContain(`revoke all on function public.${signature} from public, anon, authenticated;`)
      expect(sql).toContain(`grant execute on function public.${signature} to service_role;`)
    }
  })

  it('lists deduped primary and current roommate candidates with safe skip reasons', () => {
    const candidates = functionBody('tenant_invoice_notification_candidates')
    expect(candidates).toMatch(/returns table \(tenant_id uuid, skip_reason text\)/)
    expect(candidates).toMatch(/security definer/)
    expect(candidates).toMatch(/\bunion\b(?!\s+all)/)
    expect(candidates).toMatch(/occupant\.move_in_date <= p_as_of[\s\S]*occupant\.move_out_date is null/)
    expect(candidates).toMatch(/not public\.tenant_can_read_invoice\(candidate\.tenant_id, p_invoice_id, p_as_of\) then 'not_authorized'/)
    expect(candidates).toMatch(/link\.status = 'active'/)
    expect(candidates).toMatch(/join auth\.users auth_user on auth_user\.id = link\.auth_user_id/)
    expect(candidates).toMatch(/auth_user\.deleted_at is null/)
    expect(candidates).toMatch(/auth_user\.raw_app_meta_data ->> 'role' = 'tenant'/)
    expect(candidates).toMatch(/then 'no_portal_account'/)
  })

  it('enqueues notifications inside the invoice insert transaction behind the building gate', () => {
    const trigger = functionBody('enqueue_tenant_invoice_notification')
    expect(sql).toMatch(/create trigger invoices_enqueue_tenant_notification\s+after insert on public\.invoices\s+for each row execute function public\.enqueue_tenant_invoice_notification\(\);/)
    expect(trigger).toMatch(/if new\.status in \('void', 'draft'\) then\s+return new;/)
    expect(trigger).toMatch(/from public\.billing_periods period[\s\S]*left join public\.building_tenant_notification_settings setting/)
    expect(trigger).toMatch(/if v_building_id is null or not coalesce\(v_enabled, false\) then\s+return new;/)
    expect(trigger).toMatch(/on conflict \(invoice_id\) where kind = 'invoice\.issued' do nothing/)
    expect(trigger).toContain("public.tenant_invoice_notification_candidates(new.id, v_as_of)")
    expect(trigger).toContain("(pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh')::date")
    // Checkout settlement invoices also notify: no exclusion by source or code.
    expect(trigger).not.toMatch(/checkout/i)
    expect(trigger).not.toMatch(/net\.|http|pg_net/i)
    expect(trigger).not.toMatch(/raise/i)
    expect(sql).toContain('revoke all on function public.enqueue_tenant_invoice_notification() from public, anon, authenticated;')
  })

  it('schedules a pure SQL daily retention job for 12-month-old events', () => {
    const purge = functionBody('purge_expired_tenant_notifications')
    expect(purge).toMatch(/interval '12 months'/)
    expect(purge).toMatch(/limit p_batch_size/)
    expect(sql).toMatch(/where jobname = 'tenant-notifications-retention'[\s\S]*cron\.unschedule/)
    expect(sql).toMatch(/cron\.schedule\(\s*'tenant-notifications-retention',\s*'30 19 \* \* \*',\s*\$job\$select public\.purge_expired_tenant_notifications\(\);\$job\$\s*\)/)
    expect(sql).not.toMatch(/net\.http_post/)
  })

  it('ships a read-only verification script with rolled-back behavioral checks', () => {
    expect(verification).toMatch(/^begin;/m)
    expect(verification).toMatch(/^rollback;/m)
    expect(verification).not.toMatch(/^commit;/m)
    expect(verification).toContain('tenant-notifications-retention')
    expect(verification).toContain('relrowsecurity')
    expect(verification).toContain("'no_portal_account'")
    expect(verification).toContain("'not_authorized'")
    expect(verification).toContain('raise exception')
  })
})
