import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: vi.fn(() => ({ rpc })),
}))

describe('OperationsReportRepository snapshot performance', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    rpc.mockResolvedValue({
      data: {
        billing_period: null,
        invoices: [],
        fixed_costs: [],
        expenses: [],
        prepaid_items: [],
        closure: null,
        reserve_transactions: [],
        reserve_rate: null,
      },
      error: null,
    })
  })

  it('loads report inputs through one aggregate RPC', async () => {
    const { OperationsReportRepository } = await import('../../../server/repositories/operations-report/report')
    const event = { method: 'GET', context: {} } as never

    const snapshot = await OperationsReportRepository.fetchSnapshot(event, 'building-1', 2026, 7)

    expect(snapshot.billing.invoices).toEqual([])
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('operations_report_snapshot', {
      p_building_id: 'building-1',
      p_period_year: 2026,
      p_period_month: 7,
    })
    expect(event.context.apiPerformance.dbRoundTrips).toBe(1)
  })

  it('maps the finance RPC and degrades to null when it is not deployed', async () => {
    const { OperationsReportRepository } = await import('../../../server/repositories/operations-report/report')
    const event = { method: 'GET', context: {} } as never
    rpc.mockResolvedValueOnce({ data: { deposit_held_now: '1500000', cash_invoice_payments: 1800000, as_of: '2099-02-01T00:00:00Z' }, error: null })
    const mapped = await OperationsReportRepository.fetchFinanceSnapshot(event, 'b', 2099, 1)
    expect(rpc).toHaveBeenCalledWith('operations_report_finance_snapshot', { p_building_id: 'b', p_period_year: 2099, p_period_month: 1 })
    expect(mapped).toMatchObject({ depositHeldNow: 1_500_000, cashInvoicePayments: 1_800_000, refundsTotal: 0 })

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.operations_report_finance_snapshot' } })
    await expect(OperationsReportRepository.fetchFinanceSnapshot(event, 'b', 2099, 1)).resolves.toBeNull()
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()

    rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'permission denied' } })
    await expect(OperationsReportRepository.fetchFinanceSnapshot(event, 'b', 2099, 1)).rejects.toBeTruthy()
  })
})
