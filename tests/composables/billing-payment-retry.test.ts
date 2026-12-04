import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.hoisted(() => vi.fn())
vi.stubGlobal('$fetch', fetchMock)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function bulkPaymentOperationIds() {
  return fetchMock.mock.calls
    .filter(call => String(call[0]).endsWith('/bulk-payments'))
    .map(call => (call[1] as { body: { operation_id: string } }).body.operation_id)
}

function singlePaymentOperationIds() {
  return fetchMock.mock.calls
    .filter(call => String(call[0]).endsWith('/payments'))
    .map(call => (call[1] as { body: { operation_id: string } }).body.operation_id)
}

describe('useBillingInvoiceActions payment retry', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('replays the same operation id for a bulk-payment retry, then rotates it after success', async () => {
    const { useBillingInvoiceActions } = await import('../../app/composables/billing/useBillingInvoiceActions')
    const actions = useBillingInvoiceActions()
    const items = [{ invoice_id: 'invoice-1', amount: 1_000, payment_date: '2026-06-02' }] as never

    fetchMock.mockRejectedValueOnce(new Error('network lost'))
    fetchMock.mockResolvedValueOnce({ data: { count: 1, totalAmount: 1_000, invoiceIds: ['invoice-1'], payments: [] } })

    await expect(actions.recordBulkPayments(items)).rejects.toThrow('network lost')
    await actions.recordBulkPayments(items)

    const [failed, retried] = bulkPaymentOperationIds()
    expect(failed).toMatch(UUID)
    expect(retried).toBe(failed)

    fetchMock.mockResolvedValueOnce({ data: { count: 1, totalAmount: 1_000, invoiceIds: ['invoice-1'], payments: [] } })
    await actions.recordBulkPayments(items)
    const [, , third] = bulkPaymentOperationIds()
    expect(third).not.toBe(failed)
  })

  it('mints a different operation id for bulk payments with different payload after a failure', async () => {
    const { useBillingInvoiceActions } = await import('../../app/composables/billing/useBillingInvoiceActions')
    const actions = useBillingInvoiceActions()
    const itemsA = [{ invoice_id: 'invoice-1', amount: 1_000, payment_date: '2026-06-02' }] as never
    const itemsB = [{ invoice_id: 'invoice-2', amount: 2_000, payment_date: '2026-06-02' }] as never

    fetchMock.mockRejectedValueOnce(new Error('network lost'))
    fetchMock.mockResolvedValueOnce({ data: { count: 1, totalAmount: 2_000, invoiceIds: ['invoice-2'], payments: [] } })

    await expect(actions.recordBulkPayments(itemsA)).rejects.toThrow('network lost')
    await actions.recordBulkPayments(itemsB)

    const [forA, forB] = bulkPaymentOperationIds()
    expect(forA).toMatch(UUID)
    expect(forB).not.toBe(forA)
  })

  it('replays the same operation id for a single-payment retry, then rotates it after success', async () => {
    const { useBillingInvoiceActions } = await import('../../app/composables/billing/useBillingInvoiceActions')
    const actions = useBillingInvoiceActions()
    const input = { amount: 500_000, paid_at: '2026-06-02', payment_method: 'cash' } as never

    fetchMock.mockRejectedValueOnce(new Error('network lost'))
    fetchMock.mockResolvedValueOnce({ data: { payment: {}, invoice: {} } })

    await expect(actions.recordPayment('invoice-1', input)).rejects.toThrow('network lost')
    await actions.recordPayment('invoice-1', input)

    const [failed, retried] = singlePaymentOperationIds()
    expect(failed).toMatch(UUID)
    expect(retried).toBe(failed)

    fetchMock.mockResolvedValueOnce({ data: { payment: {}, invoice: {} } })
    await actions.recordPayment('invoice-1', input)
    const [, , third] = singlePaymentOperationIds()
    expect(third).not.toBe(failed)
  })

  it('keeps the single-payment id across an interleaved bulk submit', async () => {
    const { useBillingInvoiceActions } = await import('../../app/composables/billing/useBillingInvoiceActions')
    const actions = useBillingInvoiceActions()
    const input = { amount: 500_000, paid_at: '2026-06-02', payment_method: 'cash' } as never
    const items = [{ invoice_id: 'invoice-9', amount: 1_000, payment_date: '2026-06-02' }] as never

    fetchMock.mockRejectedValueOnce(new Error('network lost'))
    fetchMock.mockResolvedValueOnce({ data: { count: 1, totalAmount: 1_000, invoiceIds: ['invoice-9'], payments: [] } })
    fetchMock.mockResolvedValueOnce({ data: { payment: {}, invoice: {} } })

    await expect(actions.recordPayment('invoice-1', input)).rejects.toThrow('network lost')
    await actions.recordBulkPayments(items)
    await actions.recordPayment('invoice-1', input)

    const [failed, retried] = singlePaymentOperationIds()
    expect(retried).toBe(failed)
  })

  it('mints a different operation id for a single payment with different payload after a failure', async () => {
    const { useBillingInvoiceActions } = await import('../../app/composables/billing/useBillingInvoiceActions')
    const actions = useBillingInvoiceActions()
    const inputA = { amount: 500_000, paid_at: '2026-06-02', payment_method: 'cash' } as never
    const inputB = { amount: 700_000, paid_at: '2026-06-03', payment_method: 'transfer' } as never

    fetchMock.mockRejectedValueOnce(new Error('network lost'))
    fetchMock.mockResolvedValueOnce({ data: { payment: {}, invoice: {} } })

    await expect(actions.recordPayment('invoice-1', inputA)).rejects.toThrow('network lost')
    await actions.recordPayment('invoice-2', inputB)

    const [forA, forB] = singlePaymentOperationIds()
    expect(forA).toMatch(UUID)
    expect(forB).not.toBe(forA)
  })
})
