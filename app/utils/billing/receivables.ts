import type { BuildingReceivables, ReceivableItem, ReceivablesOverview } from '~/types/finance'

export type ReceivableTotals = Omit<BuildingReceivables, 'buildingId'>

/** Totals of the whole scope, or of one building. No row for a building means nothing to collect there. */
export function receivableTotals(overview: ReceivablesOverview, buildingId: string | null = null): ReceivableTotals {
  const totals: ReceivableTotals = {
    openingBalanceVnd: 0, netBilledVnd: 0, netCollectedVnd: 0, closingBalanceVnd: 0,
    overdueVnd: 0, overdueCount: 0, notOverdueCount: 0,
  }
  for (const row of overview.buildings) {
    if (buildingId !== null && row.buildingId !== buildingId) continue
    for (const key of Object.keys(totals) as (keyof ReceivableTotals)[]) totals[key] += row[key]
  }
  return totals
}

/** `YYYY-MM` -> "10/2026". */
export function periodMonthYear(period: string): string {
  const [year, month] = period.split('-')
  return `${month}/${year}`
}

/** `YYYY-MM-DD` -> "05/11", with the year when it differs from the invoice period. */
export function dueDateLabel(item: Pick<ReceivableItem, 'dueDate' | 'period'>): string | null {
  if (!item.dueDate) return null
  const [year, month, day] = item.dueDate.split('-')
  return year === item.period.slice(0, 4) ? `${day}/${month}` : `${day}/${month}/${year}`
}
