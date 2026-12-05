import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const sql = readFileSync(
  resolve(__dirname, '../../../supabase/migrations/20261209090000_billing_unissue_atomic.sql'),
  'utf8',
).toLowerCase()
const signature = 'public.unissue_billing_period_atomic(uuid, uuid, text, uuid)'

describe('atomic unissue migration', () => {
  it('is a hardened, service-role-only invoker function', () => {
    expect(sql).toContain('security invoker')
    expect(sql).toContain("set search_path = ''")
    expect(sql).toContain(`revoke all on function ${signature} from public, anon, authenticated;`)
    expect(sql).toContain(`grant execute on function ${signature} to service_role;`)
  })

  it('locks the period before invoices, matching record_bulk_payments order', () => {
    const periodLock = sql.indexOf('from public.billing_periods\n   where id = p_period_id\n   for update')
    const invoiceLock = sql.indexOf('order by invoice.id\n     for update')
    expect(periodLock).toBeGreaterThan(0)
    expect(invoiceLock).toBeGreaterThan(periodLock)
  })

  it('rechecks payment rows and protected checkout history before voiding', () => {
    expect(sql).toContain('payment.deleted_at is null')
    expect(sql).toContain("payment.funding_source <> 'cash'")
    expect(sql).toContain("charge.metadata ? 'final_bill_id'")
  })
})
