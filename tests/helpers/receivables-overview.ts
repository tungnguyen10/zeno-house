import type { ReceivablesOverview } from '~/types/finance'
import { BI_FINANCE_EXPECTED, toInvoiceBrowseRows, BI_AS_OF, BI_AS_OF_INSTANT } from '../__fixtures__/property/finance'
import { propertyFixture } from '../__fixtures__/property/buildings'

/** What the receivables endpoint answers for the BI fixture (asserted against the server in receivables-overview.test.ts). */
export function biReceivablesOverview(): ReceivablesOverview {
  const keys = ['vinhTan', 'thaoDien', 'binhThanh'] as const
  return {
    asOf: BI_AS_OF_INSTANT,
    period: '2026-12',
    reconciles: true,
    buildings: keys.map(key => ({ buildingId: propertyFixture[key].id, ...BI_FINANCE_EXPECTED[key], notOverdueCount: 1 })),
    items: toInvoiceBrowseRows()
      .filter(r => r.status !== 'void' && r.balance_amount > 0)
      .map((r) => {
        const building = Object.values(propertyFixture).find(b => b.id === r.building_id)!
        return {
          invoiceId: r.id,
          invoiceCode: r.invoice_code,
          building: { id: building.id, slug: building.id, name: building.name },
          roomId: r.room_id,
          roomNumber: r.room_number,
          period: `${r.period_year}-${String(r.period_month).padStart(2, '0')}`,
          dueDate: r.due_date,
          balanceVnd: r.balance_amount,
          partial: r.balance_amount < r.total_amount,
          overdue: r.overdue_date! < BI_AS_OF,
        }
      })
      .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)),
  }
}
