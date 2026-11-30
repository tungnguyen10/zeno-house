import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const page = readFileSync(resolve('app/pages/portal/index.vue'), 'utf8')
const spec = readFileSync(resolve('docs/capabilities/tenant-portal-ui.md'), 'utf8')

describe('portal home refreshed statement UI', () => {
  it('uses the shared portal page and type rhythm', () => {
    expect(page).toContain('space-y-5 px-4 py-5')
    // The display role belongs to the debt figure (PortalDebtSummary), the one hero amount.
    expect(page).not.toContain('portal-type-display')
    expect(page).toContain('portal-type-heading')
    expect(page).toContain('portal-type-caption')
  })

  it('renders the latest invoice as a status-coloured money statement without a side-stripe', () => {
    expect(page).not.toContain(':accent=')
    expect(page).toContain('`portal-money--${portalInvoiceStatementAccent(latestState.displayStatus)}`')
    expect(page).toContain('portal-money')
    expect(page).toContain('formatCurrencyNumber(latest.totalAmount)')
    expect(page).toContain('class="portal-money-unit"')
  })

  it('keeps the room keycard compact so the debt summary stays near the top', () => {
    expect(page).toContain('<PortalSkeleton v-if="loading" variant="card" />')
    expect(page).not.toContain('Nơi ở hiện tại')
    expect(page).not.toContain('contract.monthlyRent')
    expect(page).not.toContain('IconDoor')
    expect(page.indexOf('<!-- Identity hero')).toBeLessThan(page.indexOf('<PortalDebtSummary'))
  })

  it('labels roommate access and names the primary tenant', () => {
    expect(page).toContain("contract.assignmentRole === 'roommate'")
    expect(page).toContain('Người ở cùng')
    expect(page).toContain('Người đứng hợp đồng: {{ contract.primaryTenantName }}')
  })

  it('makes the room the hero anchor and moves identity into the footer', () => {
    const roomTitle = page.indexOf('Phòng {{ contract.roomNumber }}')
    const identityGreeting = page.indexOf('{{ greeting }}')

    expect(page).toContain('<!-- Room keycard header -->')
    expect(page).toContain('<!-- Room keycard identity footer -->')
    expect(page).toContain(
      'grid-cols-[minmax(0,1fr)_minmax(0,1fr)]',
    )
    expect(roomTitle).toBeGreaterThan(-1)
    expect(identityGreeting).toBeGreaterThan(roomTitle)
    expect(page).toContain(":to=\"contract ? '/portal/room' : undefined\"")
    expect(page).toContain('Chưa có nơi ở đang hoạt động.')
    expect(page).not.toContain('formattedDate')
  })

  it('integrates the financial overview and metrics into one card', () => {
    expect(page).toContain('const financialOverview = computed')
    expect(page).toContain('Bình quân mỗi tháng')
    expect(page).toContain('Tỷ lệ đã thanh toán')
    expect(page).toContain('grid-cols-[minmax(0,1fr)_minmax(0,1fr)]')
    expect(page).toContain('text-portal-positive-ink')
    expect(page).toContain('<!-- Integrated finance metrics -->')
    expect(page).not.toContain('<!-- Quick actions -->')
    expect(page).not.toContain("navigateTo('/portal/requests')")
    expect(page).not.toContain("navigateTo('/portal/profile')")
  })

  it('prioritizes the complete server debt summary ahead of recent history', () => {
    expect(page).toContain(':summary="financialSummary"')
    expect(page.indexOf('<PortalDebtSummary')).toBeLessThan(page.indexOf('Hóa đơn gần đây'))
    expect(page).toContain('latestState.dueLabel')
    expect(page).toContain('Theo các hóa đơn đã tải')
  })

  it('replaces misleading empty content with a retry state when bootstrap fails', () => {
    expect(page).toContain('error: bootstrapError')
    expect(page).toContain('v-if="!loading && bootstrapError"')
    expect(page).toContain('title="Không tải được trang chủ"')
    expect(page).toContain('action-label="Thử lại"')
    expect(page.indexOf('v-if="!loading && bootstrapError"')).toBeLessThan(page.indexOf('<!-- Identity hero'))
  })

  it('uses semantic second-level headings for home sections', () => {
    expect(page).toContain('<h2 class="portal-type-heading')
    expect(page).not.toContain('<h3 class="portal-type-heading')
  })

  it('records the financial overview behavior in the accepted portal spec', () => {
    expect(spec).toContain('### Requirement: Tenant financial overview')
    expect(spec).toContain('from the invoices already loaded and explicitly label that scope')
    expect(spec).toContain('exclude drafts and void invoices')
    expect(spec).toContain('up to the six newest loaded billing months in chronological order')
    expect(spec).toContain('the loaded valid invoices cover at least two distinct months')
    expect(spec).toContain('their amounts are added into one monthly bar and that month counts once in the average')
    expect(spec).toContain('Average monthly value SHALL divide by displayed month count, not invoice count')
    expect(spec).toContain('This chart SHALL NOT supply the complete outstanding-debt figure')
    expect(spec).toContain(
      'the chart displays each period’s total invoice value as one vertical bar',
    )
    expect(spec).not.toContain(
      'the chart distinguishes total invoice value from paid value',
    )
    expect(spec).toContain('chart animation is disabled')
  })
})
