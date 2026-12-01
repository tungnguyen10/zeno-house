import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const page = readFileSync(resolve('app/pages/portal/invoices/[id].vue'), 'utf8')

describe('portal invoice detail refreshed UI', () => {
  it('colours the statement amount by status (no side-stripe) with a distinct currency unit', () => {
    expect(page).not.toContain(':accent=')
    expect(page).toContain(':class="`portal-money--${portalInvoiceStatementAccent(displayStatus)}`"')
    expect(page).toContain('formatCurrencyNumber(invoice.balanceAmount)')
    expect(page).toContain('class="portal-money-unit"')
    expect(page).toContain('PortalStatusBadge')
  })

  it('titles the statement with the shared title role (D11)', () => {
    expect(page).toMatch(/<h2 class="[^"]*portal-type-title[^"]*">Kỳ \{\{/)
    expect(page).not.toContain('text-xl font-semibold')
  })

  it('passes the management contact only for invoices of the current contract (D7)', () => {
    expect(page).toContain('contract.value?.id === invoice.value?.contractId')
    expect(page).toContain(':contact="invoiceContact"')
  })

  it('renders an accessible payment progress rail only once a payment is recorded', () => {
    expect(page).toContain('tenantInvoicePaymentProgress')
    expect(page).toContain('const paymentProgress = computed')
    expect(page).toContain('role="progressbar"')
    expect(page).toContain(':aria-valuenow="paymentProgress"')
    expect(page).toContain(':style="{ width: `${paymentProgress}%` }"')
    expect(page).toContain('Tiến độ thanh toán')
    expect(page).toContain('Đã thanh toán')
    expect(page).toContain('<div v-if="showProgress"')
    expect(page).toContain('(invoice.value?.paidAmount ?? 0) > 0')
    // The headline already shows the balance, so the summary does not repeat it.
    expect(page).not.toContain('>Còn lại<')
    expect(page).not.toContain('transition-[width]')
  })

  it('puts the due date and countdown directly under the headline amount', () => {
    expect(page).toContain('portalDueCountdown(invoice.value)')
    expect(page).toContain('data-invoice-due')
    expect(page.indexOf('data-invoice-due')).toBeGreaterThan(page.indexOf('<!-- Amount: context-aware headline figure -->'))
  })

  it('renders charges as divider-led rows instead of group cards', () => {
    expect(page).toContain('<section v-for="group in chargeGroups"')
    expect(page).not.toContain('<PortalCard v-for="group in chargeGroups"')
  })

  it('matches loading placeholders to the statement and breakdown', () => {
    expect(page).toContain('variant="statement"')
    expect(page).toContain('variant="card"')
  })

  it('puts outstanding transfer instructions before charge details', () => {
    expect(page).toContain('const showOutstandingPayment = computed')
    expect(page).toContain('mode="outstanding"')
    expect(page).toContain(':profile="invoice.invoiceProfile"')
    expect(page).toContain(':amount="invoice.balanceAmount"')
    expect(page.indexOf('mode="outstanding"')).toBeLessThan(page.indexOf('<!-- Charge breakdown -->'))
  })

  it('keeps paid payment details as read-only history after charges', () => {
    expect(page).toContain('const showPaymentHistory = computed')
    expect(page).toContain('mode="history"')
    expect(page.indexOf('mode="history"')).toBeGreaterThan(page.indexOf('<!-- Charge breakdown -->'))
  })

  it('shows void context without rendering transfer instructions for void invoices', () => {
    expect(page).toContain('const isVoid = computed')
    expect(page).toContain('Hóa đơn đã hủy')
    expect(page).toContain('{{ invoice.voidReason ||')
    expect(page).toContain('v-if="!isVoid && showOutstandingPayment"')
    expect(page).toContain('v-if="!isVoid && showPaymentHistory"')
  })

  it('uses semantic section headings and formats all invoice dates', () => {
    expect(page).toContain('<h2 class="portal-type-heading')
    expect(page).not.toContain('<h3 class="portal-type-heading')
    expect(page).toContain('paymentState.value?.dueLabel')
  })

  it('keeps the invoice identity and room context ahead of the primary amount', () => {
    expect(page).toContain('Thông tin hóa đơn')
    expect(page).toContain('Phòng')
    expect(page.indexOf('Thông tin hóa đơn')).toBeLessThan(page.indexOf('<!-- Amount: context-aware headline figure -->'))
    expect(page.indexOf('<!-- Metadata: room/building + dates -->')).toBeLessThan(page.indexOf('<!-- Amount: context-aware headline figure -->'))
  })

  it('lays the detail out in two columns from lg while keeping one source order', () => {
    const grid = page.match(/<div data-invoice-detail-grid class="([^"]*)">/)
    expect(grid?.[1]).toContain('lg:grid-cols-2')
    expect(grid?.[1]).toContain('lg:items-start')
    const payment = page.indexOf('data-column="payment"')
    const details = page.indexOf('data-column="details"')
    expect(page.indexOf('data-invoice-detail-grid')).toBeLessThan(payment)
    expect(payment).toBeGreaterThan(-1)
    expect(payment).toBeLessThan(details)
    // Payment column: amount, void context, transfer instructions.
    for (const marker of ['<!-- Summary -->', '<!-- Void context -->', 'mode="outstanding"']) {
      expect(page.indexOf(marker)).toBeGreaterThan(payment)
      expect(page.indexOf(marker)).toBeLessThan(details)
    }
    // Details column: charges, payment history, settled snapshot, notes.
    for (const marker of ['<!-- Charge breakdown -->', 'portal-payment-history-heading', 'mode="history"', '<!-- Notes -->']) {
      expect(page.indexOf(marker)).toBeGreaterThan(details)
    }
  })

  it('pins the post-transfer actions to the bottom edge for outstanding invoices only', () => {
    const bar = page.slice(page.indexOf('data-payment-actions') - 60, page.indexOf('</section>', page.indexOf('data-payment-actions')))
    expect(bar).toContain('v-if="showOutstandingPayment"')
    expect(bar).toContain('sticky bottom-0')
    expect(bar).toContain('id="portal-payment-check-heading" class="sr-only"')
    // Checking is the safe default; reconciliation opens a support request.
    expect(bar.indexOf('@click="checkPayment"')).toBeLessThan(bar.indexOf('@click="reportPayment"'))
    expect(bar).toContain('aria-label="Yêu cầu đối chiếu"')
    expect(page.indexOf('data-payment-actions')).toBeGreaterThan(page.indexOf('<!-- Notes -->'))
  })
})
