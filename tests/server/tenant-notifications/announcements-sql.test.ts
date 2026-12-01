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

const sql = read('supabase/migrations/20261204090000_tenant_announcements.sql')
const verification = read('supabase/verification/tenant_announcements.sql')

function functionBody(name: string): string {
  const start = sql.indexOf(`create or replace function public.${name}(`)
  if (start < 0) return ''
  const bodyStart = sql.indexOf('$$', start)
  const bodyEnd = sql.indexOf('$$', bodyStart + 2)
  return sql.slice(start, bodyEnd + 2)
}

describe('tenant announcements migration', () => {
  it('runs in one bounded transaction and reloads the API schema', () => {
    expect(sql).toMatch(/^begin;/m)
    expect(sql).toMatch(/set local lock_timeout = '5s';/)
    expect(sql).toMatch(/notify pgrst, 'reload schema';\s*commit;\s*$/)
  })

  it('stores immutable, length-bounded plain-text announcements with one idempotency key each', () => {
    expect(sql).toMatch(/create table public\.tenant_announcements \(/)
    expect(sql).toMatch(/building_id uuid not null references public\.buildings\(id\)/)
    expect(sql).toMatch(/title text not null check \(char_length\(btrim\(title\)\) between 1 and 120 and char_length\(title\) <= 120\)/)
    expect(sql).toMatch(/body text not null check \(char_length\(btrim\(body\)\) between 1 and 2000 and char_length\(body\) <= 2000\)/)
    expect(sql).toMatch(/created_by uuid not null references auth\.users\(id\)/)
    expect(sql).toMatch(/idempotency_key uuid not null unique/)
    expect(sql).toMatch(/audience jsonb not null check \([\s\S]*?'building', 'rooms', 'tenants'/)
    expect(sql).toMatch(/on public\.tenant_announcements \(building_id, created_at desc\)/)
    expect(sql).toMatch(/before update on public\.tenant_announcements\s+for each row execute function public\.reject_tenant_announcement_update\(\)/)
    expect(functionBody('reject_tenant_announcement_update')).toContain("raise exception 'TENANT_ANNOUNCEMENT_IMMUTABLE'")
  })

  it('keeps announcements server-only without update privileges', () => {
    expect(sql).toContain('alter table public.tenant_announcements enable row level security;')
    expect(sql).toContain('revoke all on table public.tenant_announcements from public, anon, authenticated;')
    expect(sql).toMatch(/grant select, insert, delete on table public\.tenant_announcements to service_role;/)
    expect(sql).not.toMatch(/grant [^;]*update[^;]* on table public\.tenant_announcements/)
  })

  it('extends notification events with an announcement kind linked once per announcement', () => {
    expect(sql).toMatch(/check \(kind in \('invoice\.issued', 'announcement\.published'\)\)/)
    expect(sql).toMatch(/add column announcement_id uuid null references public\.tenant_announcements\(id\) on delete cascade/)
    expect(sql).toMatch(/check \(kind <> 'announcement\.published' or announcement_id is not null\)/)
    expect(sql).toMatch(/check \(kind <> 'invoice\.issued' or announcement_id is null\)/)
    expect(sql).toMatch(/create unique index tenant_notifications_announcement_published_uq\s+on public\.tenant_notifications \(announcement_id\)\s+where kind = 'announcement\.published'/)
  })

  it('resolves current residents of one building: primary and roommates, date-bounded active contracts', () => {
    const residents = functionBody('tenant_announcement_residents')
    expect(residents).toMatch(/room\.building_id = p_building_id/)
    expect(residents).toMatch(/contract\.status = 'active'/)
    expect(residents).toMatch(/contract\.start_date <= p_as_of/)
    expect(residents).toMatch(/contract\.end_date >= p_as_of/)
    expect(residents).toMatch(/occupant\.move_in_date <= p_as_of/)
    expect(residents).toMatch(/occupant\.move_out_date is null/)
    expect(residents).toMatch(/security invoker/)
  })

  it('filters the audience server-side, rejects rooms outside the building and dedupes tenants', () => {
    const audience = functionBody('tenant_announcement_audience')
    expect(audience).toContain("raise exception 'TENANT_ANNOUNCEMENT_AUDIENCE_INVALID'")
    expect(audience).toContain("raise exception 'TENANT_ANNOUNCEMENT_ROOM_OUT_OF_SCOPE'")
    expect(audience).toMatch(/room\.building_id = p_building_id/)
    expect(audience).toMatch(/distinct on \(resident\.tenant_id\)/)
    expect(audience).toMatch(/public\.tenant_has_portal_account\(/)
    const health = functionBody('tenant_has_portal_account')
    expect(health).toMatch(/link\.status = 'active'/)
    expect(health).toMatch(/auth_user\.deleted_at is null/)
    expect(health).toMatch(/raw_app_meta_data ->> 'role' = 'tenant'/)
    expect(health).toMatch(/security definer/)
  })

  it('previews counts without exposing device endpoints or keys', () => {
    const preview = functionBody('preview_tenant_announcement_audience')
    expect(preview).toMatch(/full_name/)
    expect(preview).toMatch(/room_number/)
    expect(preview).toMatch(/subscription\.status = 'active'/)
    expect(preview).not.toMatch(/endpoint|p256dh|auth_secret/)
  })

  it('publishes content, recipients, send intent and audit atomically with replay and audience recheck', () => {
    const publish = functionBody('publish_tenant_announcement')
    expect(sql).toMatch(/create or replace function public\.publish_tenant_announcement\(\s*p_actor uuid,\s*p_building uuid,\s*p_title text,\s*p_body text,\s*p_audience jsonb,\s*p_idempotency_key uuid,\s*p_expected_recipient_ids uuid\[\]\s*\)/)
    expect(publish).toMatch(/pg_advisory_xact_lock/)
    expect(publish).toMatch(/where announcement\.idempotency_key = p_idempotency_key/)
    expect(publish).toContain("'replayed', true")
    expect(publish).toContain("raise exception 'TENANT_ANNOUNCEMENT_IDEMPOTENCY_CONFLICT'")
    expect(publish).toContain("raise exception 'AUDIENCE_CHANGED'")
    expect(publish).toContain("raise exception 'TENANT_ANNOUNCEMENT_NO_RECIPIENTS'")
    expect(publish).toMatch(/insert into public\.tenant_announcements/)
    expect(publish).toMatch(/insert into public\.tenant_notifications \(building_id, kind, announcement_id, push_fanout_state\)/)
    expect(publish).toMatch(/'announcement\.published', v_announcement_id, 'pending'/)
    expect(publish).toMatch(/insert into public\.tenant_notification_recipients \(notification_id, tenant_id, skip_reason\)/)
    expect(publish).toContain("'no_portal_account'")
    expect(publish).toMatch(/insert into public\.audit_events \(/)
    expect(publish).toContain("'tenant_announcement.published'")
    // Audit is a plain statement in the same function: any failure aborts the whole publish.
    expect(publish).not.toMatch(/exception\s+when/i)
    // Order: announcement → notification → recipients → audit.
    const order = [
      'insert into public.tenant_announcements',
      'insert into public.tenant_notifications',
      'insert into public.tenant_notification_recipients',
      'insert into public.audit_events',
    ].map(fragment => publish.indexOf(fragment))
    expect(order.every(index => index > 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  it('rechecks residency before sending a queued announcement push', () => {
    const checks = functionBody('tenant_push_delivery_send_checks')
    expect(checks).toMatch(/notification\.kind = 'announcement\.published'/)
    expect(checks).toMatch(/public\.tenant_is_current_resident\(/)
    expect(checks).toContain("'not_resident'")
    // Existing invoice rechecks stay intact.
    expect(checks).toContain("'invoice_unavailable'")
    expect(checks).toMatch(/public\.tenant_can_read_invoice\(/)
    expect(checks).toContain("'account_inactive'")
  })

  it('purges expired announcements with the 12-month inbox retention', () => {
    const purge = functionBody('purge_expired_tenant_notifications')
    expect(purge).toMatch(/delete from public\.tenant_notifications/)
    expect(purge).toMatch(/delete from public\.tenant_announcements/)
    expect(purge).toMatch(/interval '12 months'/)
  })

  it('aggregates history and result counts for managers', () => {
    const stats = functionBody('tenant_announcement_stats')
    for (const column of ['recipient_count', 'inbox_count', 'without_account_count', 'read_count', 'push_people_count', 'push_device_count', 'push_accepted_count', 'push_failed_count', 'push_skipped_count', 'push_pending_count']) {
      expect(stats).toContain(column)
    }
  })

  it('grants every new function to service_role only', () => {
    for (const signature of [
      'tenant_has_portal_account(uuid)',
      'tenant_is_current_resident(uuid, uuid, date)',
      'tenant_announcement_residents(uuid, date)',
      'tenant_announcement_audience(uuid, jsonb, date)',
      'preview_tenant_announcement_audience(uuid, jsonb)',
      'publish_tenant_announcement(uuid, uuid, text, text, jsonb, uuid, uuid[])',
      'tenant_announcement_stats(uuid[])',
    ]) {
      expect(sql).toContain(`revoke all on function public.${signature} from public, anon, authenticated;`)
      expect(sql).toContain(`grant execute on function public.${signature} to service_role;`)
    }
  })

  it('ships a rolled-back verification script with behavioral markers', () => {
    expect(verification).toMatch(/^begin;/m)
    expect(verification).toMatch(/rollback;\s*$/)
    for (const marker of [
      'TENANT_ANNOUNCEMENT_AUDIENCE_DEDUPE',
      'TENANT_ANNOUNCEMENT_AUDIENCE_DATES',
      'TENANT_ANNOUNCEMENT_NO_ACCOUNT',
      'TENANT_ANNOUNCEMENT_AUDIENCE_CHANGED',
      'TENANT_ANNOUNCEMENT_REPLAY',
      'TENANT_ANNOUNCEMENT_ROOM_SCOPE',
      'TENANT_ANNOUNCEMENT_SEND_CHECK',
    ]) {
      expect(verification).toContain(marker)
    }
  })
})
