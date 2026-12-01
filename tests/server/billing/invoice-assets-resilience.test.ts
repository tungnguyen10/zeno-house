import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Invoice, InvoicePayment } from '~/types/billing'
import { buildInvoice, buildInvoicePayment } from '../../__fixtures__/billing/invoice'
import { buildPeriod } from '../../__fixtures__/billing/period'

const mocks = vi.hoisted(() => ({
  findInvoice: vi.fn(), findManyInvoices: vi.fn(), listCharges: vi.fn(), listChargesByInvoiceIds: vi.fn(),
  findPeriod: vi.fn(), findManyPeriods: vi.fn(), findManyBuildings: vi.fn(), listPayments: vi.fn(),
  resolveTenantId: vi.fn(), resolveTenantInvoiceScope: vi.fn(), findTenantDetail: vi.fn(), assertBuildingScope: vi.fn(),
  findSnapshots: vi.fn(), signAsset: vi.fn(), findCurrentProfile: vi.fn(),
}))

vi.mock('../../../server/repositories/billing/invoices', () => ({
  InvoiceRepository: {
    findByIdentifier: mocks.findInvoice, findManyByIdentifiers: mocks.findManyInvoices,
    listCharges: mocks.listCharges, listChargesByInvoiceIds: mocks.listChargesByInvoiceIds,
  },
}))
vi.mock('../../../server/repositories/billing/periods', () => ({
  BillingPeriodRepository: { findById: mocks.findPeriod, findManyByIds: mocks.findManyPeriods },
}))
vi.mock('../../../server/repositories/billing/payments', () => ({
  InvoicePaymentRepository: { listByInvoice: mocks.listPayments },
}))
vi.mock('../../../server/repositories/buildings', () => ({
  BuildingRepository: { findManyByIds: mocks.findManyBuildings },
}))
vi.mock('../../../server/repositories/building-invoice-profiles', () => ({
  BuildingInvoiceProfileRepository: {
    findInvoiceSnapshotsByIds: mocks.findSnapshots,
    signAsset: mocks.signAsset,
    findByBuildingId: mocks.findCurrentProfile,
  },
}))
vi.mock('../../../server/repositories/tenant-portal/invoices', () => ({
  TenantInvoiceRepository: { findDetail: mocks.findTenantDetail },
}))
vi.mock('../../../server/services/tenant-portal/invoice-scope', () => ({
  resolveTenantInvoiceScope: mocks.resolveTenantInvoiceScope,
}))
vi.mock('../../../server/utils/scope', () => ({
  resolveTenantId: mocks.resolveTenantId,
  assertBuildingScope: mocks.assertBuildingScope,
}))
vi.mock('../../../server/services/billing/drafts', () => ({ BillingDraftService: {} }))
vi.mock('../../../server/services/billing/display', () => ({
  BillingDisplayResolver: vi.fn(function BillingDisplayResolver() {
    return {
      enrichInvoices: async (invoices: Invoice[]) => invoices,
      enrichPayments: async (payments: InvoicePayment[]) => payments,
      loadTenants: async () => new Map([['tenant-1', { email: 'tenant@example.test' }]]),
    }
  }),
}))

const snapshot = {
  schema_version: 1,
  bank_name: 'Ngân hàng tại thời điểm phát hành',
  account_holder: 'CHỦ TÀI KHOẢN CŨ',
  account_number: '1234567890',
  transfer_content: 'INV-2026-05-0001 A101',
  qr_image_path: 'building-1/qr/historical.webp',
  logo_image_path: 'building-1/logo/historical.webp',
  snapshotted_at: '2026-05-31T00:00:00Z',
}
const invoice = buildInvoice({ status: 'partial', paidAmount: 1_000_000, balanceAmount: 2_500_000 })
const payment = buildInvoicePayment()
const charge = { id: 'charge-1', invoiceId: invoice.id, chargeType: 'rent', label: 'Tiền thuê', quantity: 1, unitPrice: 3_500_000, amount: 3_500_000, sortOrder: 0 }
const tenantInvoice = {
  id: invoice.id, invoice_code: invoice.invoiceCode, billing_period_id: invoice.billingPeriodId,
  period_year: 2026, period_month: 5, building_id: 'building-1', building_name: 'Zeno', building_slug: 'zeno',
  room_id: invoice.roomId, room_number: 'A101', contract_id: invoice.contractId, contract_code: 'HD-1',
  tenant_id: invoice.tenantId, tenant_name: 'Khách giả lập', total_amount: invoice.totalAmount,
  paid_amount: invoice.paidAmount, balance_amount: invoice.balanceAmount, due_date: invoice.dueDate,
  grace_period_days: invoice.gracePeriodDays, overdue_date: invoice.overdueDate, status: invoice.status,
  issued_at: invoice.issuedAt, voided_at: null, void_reason: null, notes: null,
}

type Consumer = 'tenant detail' | 'operator detail' | 'bulk print'
const consumers: Consumer[] = ['tenant detail', 'operator detail', 'bulk print']

async function loadThrough(consumer: Consumer) {
  const event = { context: {} } as never
  const admin = { id: 'admin-1', app_metadata: { role: 'admin' } } as never
  if (consumer === 'tenant detail') {
    const { TenantInvoiceService } = await import('../../../server/services/tenant-portal/invoices')
    const result = await TenantInvoiceService.getDetail(event,
      { id: 'auth-tenant', app_metadata: { role: 'tenant' } } as never, invoice.id, '2026-06-01')
    return { profile: result.invoiceProfile, charges: result.charges, payments: result.payments, balance: result.balanceAmount }
  }
  if (consumer === 'operator detail') {
    const { InvoiceService } = await import('../../../server/services/billing/invoices')
    const result = await InvoiceService.getWithCharges(event, admin, invoice.id)
    return { profile: result.invoiceProfile, charges: result.charges, payments: result.payments, balance: result.invoice.balanceAmount }
  }
  const { InvoicePrintService } = await import('../../../server/services/billing/invoice-print')
  const [result] = await InvoicePrintService.getPrintData(event, admin, [invoice.id])
  if (!result) throw new Error('Expected an invoice for printing')
  return { profile: result.invoiceProfile, charges: result.charges, payments: undefined, balance: result.invoice.balanceAmount }
}

describe.each(consumers)('optional invoice assets through %s', (consumer) => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('can', () => true)
    mocks.findInvoice.mockResolvedValue(invoice)
    mocks.findManyInvoices.mockResolvedValue([invoice])
    mocks.listCharges.mockResolvedValue([charge])
    mocks.listChargesByInvoiceIds.mockResolvedValue(new Map([[invoice.id, [charge]]]))
    const period = buildPeriod({ status: 'issued' })
    mocks.findPeriod.mockResolvedValue(period)
    mocks.findManyPeriods.mockResolvedValue([period])
    mocks.findManyBuildings.mockResolvedValue([{ id: 'building-1', name: 'Zeno', address: 'Địa chỉ giả lập' }])
    mocks.listPayments.mockResolvedValue([payment])
    mocks.resolveTenantId.mockResolvedValue('tenant-1')
    mocks.resolveTenantInvoiceScope.mockResolvedValue({ tenantId: 'tenant-1' })
    mocks.assertBuildingScope.mockResolvedValue(undefined)
    mocks.findTenantDetail.mockResolvedValue({
      invoice: tenantInvoice,
      charges: [{ id: charge.id, invoice_id: invoice.id, charge_type: charge.chargeType, label: charge.label,
        quantity: charge.quantity, unit_price: charge.unitPrice, amount: charge.amount, sort_order: 0 }],
      payments: [{ id: payment.id, amount: payment.amount, paid_at: payment.paidAt,
        payment_method: payment.paymentMethod, funding_source: 'cash' }],
    })
    mocks.findSnapshots.mockResolvedValue(new Map([[invoice.id, snapshot]]))
    mocks.signAsset.mockImplementation(async (_event, path: string) => `signed:${path}`)
  })

  it.each(['qr', 'logo', 'both'])('keeps financial data and snapshot text when %s signing fails', async (failed) => {
    mocks.signAsset.mockImplementation(async (_event, path: string) => {
      if (failed === 'both' || path.includes(`/${failed}/`)) throw new Error('Storage unavailable')
      return `signed:${path}`
    })

    const result = await loadThrough(consumer)

    expect(result.balance).toBe(2_500_000)
    expect(result.charges).toEqual([expect.objectContaining({ id: 'charge-1', amount: 3_500_000 })])
    if (consumer !== 'bulk print') {
      expect(result.payments).toEqual([expect.objectContaining({ id: 'payment-1', amount: 1_000_000 })])
    }
    // The tenant portal renders text only, so its DTO never signs QR or logo assets.
    const tenantDetail = consumer === 'tenant detail'
    expect(result.profile).toEqual({
      bankName: snapshot.bank_name, accountHolder: snapshot.account_holder,
      accountNumber: snapshot.account_number, transferContent: snapshot.transfer_content,
      snapshottedAt: snapshot.snapshotted_at,
      qrImageUrl: tenantDetail || failed === 'qr' || failed === 'both' ? null : `signed:${snapshot.qr_image_path}`,
      logoImageUrl: tenantDetail || failed === 'logo' || failed === 'both' ? null : `signed:${snapshot.logo_image_path}`,
    })
    if (tenantDetail) expect(mocks.signAsset).not.toHaveBeenCalled()
    expect(mocks.findCurrentProfile).not.toHaveBeenCalled()
  })

  it('still rejects authorization failures before signing optional assets', async () => {
    const denied = { statusCode: 403 }
    if (consumer === 'tenant detail') mocks.resolveTenantId.mockRejectedValueOnce(denied)
    else mocks.assertBuildingScope.mockRejectedValueOnce(denied)

    await expect(loadThrough(consumer)).rejects.toMatchObject(denied)
    expect(mocks.findSnapshots).not.toHaveBeenCalled()
    expect(mocks.signAsset).not.toHaveBeenCalled()
  })

  it('still rejects invoice snapshot data failures', async () => {
    mocks.findSnapshots.mockRejectedValueOnce(new Error('Invoice data unavailable'))
    await expect(loadThrough(consumer)).rejects.toThrow('Invoice data unavailable')
    expect(mocks.signAsset).not.toHaveBeenCalled()
  })
})
