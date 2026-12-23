import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import { biFinanceFixture, toInvoiceBrowseRows } from '../../__fixtures__/property/finance'
import { propertyFixture } from '../../__fixtures__/property/buildings'
import { createFakeSupabase, type FakeSupabase } from '../performance/fake-supabase'
import { applyPostgrestOps } from '../performance/postgrest-eval'

const holder = vi.hoisted(() => ({ fake: null as unknown }))
vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: () => holder.fake,
  serverSupabaseClient: () => holder.fake,
}))

const VINH_TAN = propertyFixture.vinhTan.id
let event = { method: 'GET', context: {} } as unknown as H3Event

function paymentRows() {
  return biFinanceFixture.payments.map((p) => {
    const invoice = biFinanceFixture.invoices.find(i => i.id === p.invoice_id)!
    return {
      invoice_id: p.invoice_id,
      amount: p.amount,
      paid_at: p.paid_at,
      deleted_at: null,
      funding_source: 'deposit',
      invoices: {
        status: invoice.status,
        billing_periods: { building_id: invoice.building_id, period_year: invoice.period_year, period_month: invoice.period_month },
      },
    }
  })
}

function install(overrides: { payments?: unknown[] } = {}): FakeSupabase {
  const fake = createFakeSupabase({
    tables: {
      invoice_browse_rows: ops => applyPostgrestOps(toInvoiceBrowseRows() as never, ops) as never,
      invoice_payments: ops => applyPostgrestOps((overrides.payments ?? paymentRows()) as never, ops) as never,
    },
  })
  holder.fake = fake
  return fake
}

async function repo() {
  return (await import('../../../server/repositories/finance/building-receivables')).BuildingReceivablesRepository
}

beforeEach(() => {
  event = { method: 'GET', context: {} } as unknown as H3Event
  install()
})

describe('BuildingReceivablesRepository', () => {
  it('lists the Vĩnh Tân invoices in scope and no future-period invoice', async () => {
    const invoices = await (await repo()).listInvoices(event, { buildingId: VINH_TAN, period: { year: 2026, month: 12 } })
    expect(invoices.map(i => `${i.periodMonth}:${i.id}`).sort()).toEqual([
      '10:bi-inv-vinh-tan-101-202610',
      '12:bi-inv-vinh-tan-102-202612',
      '12:bi-inv-vinh-tan-103-202612',
    ])
    expect(invoices.every(i => i.periodYear === 2026 && i.periodMonth <= 12)).toBe(true)
    const november = await (await repo()).listInvoices(event, { buildingId: VINH_TAN, period: { year: 2026, month: 11 } })
    expect(november.some(i => i.periodMonth === 12)).toBe(false)
  })

  it('lists payments since the Vietnam start of the period and never filters by funding source', async () => {
    const fake = install()
    const payments = await (await repo()).listPaymentsSince(event, { buildingId: VINH_TAN, fromInstant: '2026-11-30T17:00:00.000Z' })
    expect(payments.map(p => p.invoiceId).sort()).toEqual(['bi-inv-vinh-tan-102-202612', 'bi-inv-vinh-tan-103-202612'])
    expect(payments.reduce((sum, p) => sum + p.amountVnd, 0)).toBe(18_500_000)
    expect(payments.every(p => p.paidAt >= '2026-11-30T17:00:00.000Z' && !p.deleted)).toBe(true)
    expect(fake.calls.some(c => c.name === 'invoice_payments')).toBe(true)
  })

  it('carries the invoice period and status from the payments query on every payment row', async () => {
    const payments = await (await repo()).listPaymentsSince(event, { buildingId: VINH_TAN, fromInstant: '2026-11-30T17:00:00.000Z' })
    expect(payments.length).toBeGreaterThan(0)
    for (const payment of payments) {
      const invoice = biFinanceFixture.invoices.find(i => i.id === payment.invoiceId)!
      expect(payment.invoicePeriodYear).toBe(invoice.period_year)
      expect(payment.invoicePeriodMonth).toBe(invoice.period_month)
      expect(payment.invoiceStatus).toBe(invoice.status)
    }
  })

  it('has no funding_source filter in the payments query', async () => {
    const seen: string[] = []
    holder.fake = createFakeSupabase({
      tables: { invoice_payments: (ops) => { seen.push(...ops.map(o => `${o.method}:${String(o.args[0])}`)); return [] } },
    })
    await (await repo()).listPaymentsSince(event, { buildingId: VINH_TAN, fromInstant: '2026-11-30T17:00:00.000Z' })
    expect(seen.join(' ')).not.toContain('funding_source')
    expect(seen).toEqual(expect.arrayContaining(['is:deleted_at', 'neq:invoices.status', 'gte:paid_at', 'eq:invoices.billing_periods.building_id']))
  })

  it('throws RangeError for a fractional amount', async () => {
    install({ payments: [{ ...paymentRows()[0]!, amount: '1.5', paid_at: '2026-12-12T03:00:00.000Z', invoices: { status: 'paid', billing_periods: { building_id: VINH_TAN } } }] })
    await expect((await repo()).listPaymentsSince(event, { buildingId: VINH_TAN, fromInstant: '2026-11-30T17:00:00.000Z' }))
      .rejects.toBeInstanceOf(RangeError)
  })
})
