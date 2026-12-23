import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type {
  BuildingReceivables,
  ReceivableItem,
  ReceivablesOverview,
  ScopedReceivableInvoice,
  ScopedReceivablePayment,
} from '~/types/finance'
import { isOverdueInvoice, PAYABLE_INVOICE_STATUSES } from '~/utils/billing/overdue'
import { BuildingReceivablesRepository } from '../../repositories/finance/building-receivables'
import { vietnamDateISO } from '../../utils/date'
import { throwInternal } from '../../utils/errors'
import { buildingFinanceSummaryEnabled } from './flags'
import { periodStartInstant } from './period'
import { computeBuildingFinance } from './rules'

/** Rows sent per building and group; the counts always cover every invoice. */
const ITEMS_PER_GROUP = 5

function groupByBuilding<T extends { buildingId: string }>(rows: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const group = groups.get(row.buildingId)
    if (group) group.push(row)
    else groups.set(row.buildingId, [row])
  }
  return groups
}

/** Earliest due first; an invoice without a due date goes last. */
function byDueDate(a: ReceivableItem, b: ReceivableItem): number {
  return (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')
    || a.period.localeCompare(b.period)
    || a.invoiceId.localeCompare(b.invoiceId)
}

function toItem(invoice: ScopedReceivableInvoice, today: string): ReceivableItem {
  return {
    invoiceId: invoice.id,
    invoiceCode: invoice.invoiceCode,
    building: { id: invoice.buildingId, slug: invoice.buildingSlug, name: invoice.buildingName },
    roomId: invoice.roomId,
    roomNumber: invoice.roomNumber,
    period: `${invoice.periodYear}-${String(invoice.periodMonth).padStart(2, '0')}`,
    dueDate: invoice.dueDate,
    balanceVnd: invoice.balanceVnd,
    partial: invoice.balanceVnd < invoice.totalVnd,
    overdue: isOverdueInvoice({ status: invoice.status, balance: invoice.balanceVnd, overdueDate: invoice.overdueDate }, today),
  }
}

/** Pure part of `getReceivablesOverview`: figures per building with the §13.5 rule, plus the unpaid list. */
export function buildReceivablesOverview(input: {
  period: { year: number, month: number }
  today: string
  invoices: ScopedReceivableInvoice[]
  payments: ScopedReceivablePayment[]
  allOverdue: boolean
}): Pick<ReceivablesOverview, 'buildings' | 'items' | 'reconciles'> {
  const { period, today } = input
  const invoicesOf = groupByBuilding(input.invoices)
  const paymentsOf = groupByBuilding(input.payments)
  const buildings: BuildingReceivables[] = []
  const items: ReceivableItem[] = []
  let reconciles = true

  for (const buildingId of new Set([...invoicesOf.keys(), ...paymentsOf.keys()])) {
    const invoices = invoicesOf.get(buildingId) ?? []
    const result = computeBuildingFinance({ period, today, invoices, payments: paymentsOf.get(buildingId) ?? [] })
    if (!result.finance) continue
    if (!result.reconciles) reconciles = false

    const unpaid = invoices
      .filter(i => i.balanceVnd > 0 && (PAYABLE_INVOICE_STATUSES as readonly string[]).includes(i.status))
      .map(i => toItem(i, today))
      .sort(byDueDate)
    const overdue = unpaid.filter(i => i.overdue)
    const notOverdue = unpaid.filter(i => !i.overdue)
    buildings.push({ buildingId, ...result.finance, notOverdueCount: notOverdue.length })
    items.push(...(input.allOverdue ? overdue : overdue.slice(0, ITEMS_PER_GROUP)), ...notOverdue.slice(0, ITEMS_PER_GROUP))
  }

  return { buildings, items: items.sort(byDueDate), reconciles }
}

/**
 * Receivables of every building in `buildingIds` (`null` = all). The caller resolves the scope.
 * `null` when the finance flag is off. Failures throw: a missing figure must never read as 0.
 */
export async function getReceivablesOverview(
  event: H3Event,
  user: AuthUser,
  input: { buildingIds: string[] | null, allOverdue?: boolean },
): Promise<ReceivablesOverview | null> {
  requireCapability(user, 'billing.read', 'Không có quyền xem công nợ')
  if (!buildingFinanceSummaryEnabled()) return null

  const today = vietnamDateISO()
  const period = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }
  const { buildingIds } = input
  try {
    const [invoices, payments] = await Promise.all([
      BuildingReceivablesRepository.listInvoicesInScope(event, { buildingIds, period }),
      BuildingReceivablesRepository.listPaymentsInScopeSince(event, {
        buildingIds,
        fromInstant: periodStartInstant(period.year, period.month),
      }),
    ])
    return {
      asOf: new Date().toISOString(),
      period: today.slice(0, 7),
      ...buildReceivablesOverview({ period, today, invoices, payments, allOverdue: input.allOverdue ?? false }),
    }
  }
  catch (error) {
    // Bad amounts or dates; database errors are already mapped by the repository.
    if (error instanceof RangeError) throwInternal(error, 'finance.receivables.overview')
    throw error
  }
}
