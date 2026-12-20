import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { BuildingFinance } from '~/types/finance'
import type { PropertyDataWarning } from '~/types/property'
import { BuildingReceivablesRepository } from '../../repositories/finance/building-receivables'
import { vietnamDateISO } from '../../utils/date'
import { buildingFinanceSummaryEnabled } from './flags'
import { computeBuildingFinance } from './rules'

export { buildingFinanceSummaryEnabled } from './flags'

/** 00:00 on the first day of the period, Vietnam time (UTC+7), as a UTC instant. */
function periodStartInstant(year: number, month: number): string {
  return new Date(Date.UTC(year, month - 1, 1) - 7 * 60 * 60 * 1000).toISOString()
}

/**
 * Design §13.5 states: flag off or no billing.read -> no `finance` key; error -> no key plus a warning;
 * nothing in scope -> `finance: null`; otherwise the figures.
 */
export async function getBuildingFinance(
  event: H3Event,
  user: AuthUser,
  input: { buildingId: string },
): Promise<{ finance?: BuildingFinance | null, warnings: PropertyDataWarning[] }> {
  if (!buildingFinanceSummaryEnabled() || !can(user, 'billing.read')) return { warnings: [] }

  const today = vietnamDateISO()
  const period = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }
  try {
    const [invoices, payments] = await Promise.all([
      BuildingReceivablesRepository.listInvoices(event, { buildingId: input.buildingId, period }),
      BuildingReceivablesRepository.listPaymentsSince(event, {
        buildingId: input.buildingId,
        fromInstant: periodStartInstant(period.year, period.month),
      }),
    ])
    const { finance, reconciles } = computeBuildingFinance({ period, today, invoices, payments })
    const warnings: PropertyDataWarning[] = reconciles ? [] : [{ code: 'FINANCE_RECONCILIATION_MISMATCH' }]
    return { finance, warnings }
  }
  catch (error) {
    // Never log the building id or amounts.
    console.warn('[finance] FINANCE_UNAVAILABLE', { reason: error instanceof RangeError ? (error.message.startsWith('Invalid instant') ? 'date' : 'amount') : 'db' })
    return { warnings: [{ code: 'FINANCE_UNAVAILABLE' }] }
  }
}
