import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const file = '20261211090000_operations_report_finance_snapshot.sql'
const raw = readFileSync(resolve(__dirname, `../../../supabase/migrations/${file}`), 'utf8').toLowerCase()
const fixture = readFileSync(resolve(__dirname, '../../../supabase/tests/p06-2-finance-metrics.sql'), 'utf8').toLowerCase()

describe('operations report finance snapshot migration', () => {
  it('is one transaction with a lock timeout', () => {
    expect(raw.trimStart().startsWith('--') || raw.trimStart().startsWith('begin;')).toBe(true)
    expect(raw).toContain('begin;')
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
  })

  it('adds one hardened, read-only, service-role-only function', () => {
    expect(raw).toContain(
      'create function public.operations_report_finance_snapshot(p_building_id uuid, p_period_year integer, p_period_month integer)',
    )
    expect(raw).toContain('language sql')
    expect(raw).toContain('stable')
    expect(raw).toContain('security invoker')
    expect(raw).toContain("set search_path = ''")
    expect(raw).toContain('revoke all on function public.operations_report_finance_snapshot(uuid, integer, integer) from public, anon, authenticated;')
    expect(raw).toContain('grant execute on function public.operations_report_finance_snapshot(uuid, integer, integer) to service_role;')
    expect(raw).not.toContain('create or replace')
    expect(raw.match(/create function/g)).toHaveLength(1)
  })

  it('reuses the D-11 balance and returns every documented key', () => {
    expect(raw).toContain('public.contract_checkout_source_balance(s.id)')
    expect(raw).toContain("s.source_type = 'deposit' and s.payment_id is null")
    for (const key of [
      'period_deposit_offset', 'period_credit_offset', 'cash_invoice_payments', 'cash_deposit_offsets',
      'deposit_receipts', 'other_contract_receipts', 'other_income_received', 'refunds_total',
      'deposit_refunds', 'deposit_held_now', 'as_of',
    ]) expect(raw).toContain(`'${key}'`)
    expect(raw).toContain('p.deleted_at is null')
    expect(raw).toContain("i.status <> 'void'")
    expect(raw).toContain('o.voided_at is null')
  })

  it('changes no data', () => {
    for (const forbidden of ['insert into', 'update public.', 'delete from', 'truncate', 'drop ', 'alter table']) {
      expect(raw).not.toContain(forbidden)
    }
  })

  it('ships a rollback-only fixture', () => {
    expect(fixture.trimStart().startsWith('--')).toBe(true)
    expect(fixture).toContain('begin;')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(fixture).not.toMatch(/\bcommit\s*;/)
    for (let i = 1; i <= 8; i++) expect(fixture).toContain(`check ${i} ok`)
  })
})
