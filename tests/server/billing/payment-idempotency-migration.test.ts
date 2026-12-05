import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const sql = readFileSync(
  resolve(__dirname, '../../../supabase/migrations/20261209100000_billing_payment_idempotency.sql'),
  'utf8',
).toLowerCase()
const signature = 'public.record_bulk_payments_idempotent(uuid, jsonb, uuid)'

describe('payment idempotency migration', () => {
  it('is a hardened, service-role-only invoker function', () => {
    expect(sql).toContain('security invoker')
    expect(sql).toContain("set search_path = ''")
    expect(sql).toContain(`revoke all on function ${signature} from public, anon, authenticated;`)
    expect(sql).toContain(`grant execute on function ${signature} to service_role;`)
  })

  it('serializes one operation id and binds it to a payload fingerprint', () => {
    expect(sql).toContain('pg_advisory_xact_lock')
    expect(sql).toContain("'billing.payments:'")
    expect(sql).toContain('sha256')
    expect(sql).toContain('payment_operation_conflict')
  })

  it('wraps the existing bulk payment rpc instead of replacing it', () => {
    expect(sql).toContain('from public.record_bulk_payments(p_actor_id, p_payments, p_operation_id)')
    expect(sql).not.toMatch(/create or replace function public\.record_bulk_payments\(/)
  })
})
