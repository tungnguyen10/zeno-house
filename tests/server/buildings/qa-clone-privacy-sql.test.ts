import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const path = resolve('supabase/migrations/20261207090000_phase01_qa_clone_privacy.sql')
const sql = existsSync(path) ? readFileSync(path, 'utf8') : ''
const body = sql.replace(/--[^\n]*/g, '')

describe('QA clone privacy rollout contract', () => {
  it('serializes with legacy retries and rejects their markers before creating a new clone', () => {
    expect(body).toContain("pg_catalog.hashtextextended('building.qa_clone:' || p_idempotency_key::text, 0)")
    expect(body).toContain("where operation.idempotency_key = 'building.qa_clone:' || p_idempotency_key::text")
    const check = body.indexOf("raise exception 'QA_CLONE_LEGACY_RECONCILIATION_REQUIRED'")
    expect(check).toBeGreaterThan(0)
    expect(check).toBeLessThan(body.indexOf('insert into public.buildings'))
  })

  it('provides a separately named service-only RPC and disables the unsafe legacy entry point', () => {
    expect(body).toContain('create or replace function public.clone_building_for_qa_sanitized(')
    expect(body).toContain('revoke all on function public.clone_building_for_qa_sanitized(uuid, uuid, text, uuid) from public, anon, authenticated;')
    expect(body).toContain('grant execute on function public.clone_building_for_qa_sanitized(uuid, uuid, text, uuid) to service_role;')
    expect(body).toContain('revoke all on function public.clone_building_for_qa(uuid, uuid, text, uuid) from public, anon, authenticated, service_role;')
    expect(body).toContain("set search_path = ''")
    expect(body).toContain("set local lock_timeout = '5s'")
  })

  it('never copies source owner/lessor identity, payment profiles, snapshots or private asset references', () => {
    for (const expression of [
      'v_source.owner_name', 'v_source.owner_phone', 'v_source.owner_email',
      'v_source.address', 'v_source.description',
      'profile.lessor_full_name', 'profile.lessor_date_of_birth', 'profile.lessor_permanent_address',
      'profile.lessor_id_number', 'profile.lessor_id_issued_date', 'profile.lessor_id_issued_place',
      'profile.lessor_phone', 'profile.lessor_email', 'profile.brand_name',
      'profile.bank_name', 'profile.account_holder', 'profile.account_number',
      'profile.qr_image_path', 'profile.logo_image_path', 'invoice.invoice_profile_snapshot',
      'template.note', 'item.note', 'room.description', 'charge.metadata',
    ]) expect(body).not.toContain(expression)
    expect(body).not.toContain('insert into public.building_invoice_profiles')
    expect(body).toContain("'Địa chỉ QA (dữ liệu giả)'")
    expect(body).toContain("'QA Bên cho thuê'")
  })

  it('reuses transactional clone mapping and fake tenants without backfilling any existing data', () => {
    expect(body).toContain('pg_advisory_xact_lock')
    expect(body).toContain('pg_temp.qa_clone_map')
    expect(body).toContain("'QA Người thuê '")
    expect(body).toContain('insert into public.audit_events')
    expect(body).toContain('insert into public.audit_operations')
    // Only mapped destination rows may be updated (closed-period/archive staging).
    expect(body).not.toMatch(/update\s+public\.buildings/i)
    expect(body).toContain('where qa_period.id = m.new_id')
    expect(body).toContain('where qa_room.id = m.new_id and qa_room.building_id = v_qa_id')
    expect(body).not.toMatch(/delete\s+from\s+public\./i)
    expect(body).toMatch(/notify pgrst, 'reload schema';\s*commit;\s*$/)
  })
})
