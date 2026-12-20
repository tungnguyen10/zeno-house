import type { BuildingFinance, ReceivableInvoice, ReceivablePayment } from '~/types/finance'
import { isOverdueInvoice } from '~/utils/billing/overdue'

const INTEGER_STRING = /^-?\d+$/
const NOT_RECEIVABLE_STATUSES = ['void', 'draft']

/** Accepts a safe integer or an integer string; anything else (floats, NaN, null, unsafe) throws. */
export function toSafeVnd(value: unknown): number {
  const n = typeof value === 'number'
    ? value
    : typeof value === 'string' && INTEGER_STRING.test(value) ? Number(value) : Number.NaN
  if (!Number.isSafeInteger(n)) throw new RangeError(`Not a safe integer VND amount: ${String(value)}`)
  return n
}

/** Vietnam (Asia/Ho_Chi_Minh) calendar date, YYYY-MM-DD, of an ISO instant. */
export function vietnamDateOfInstant(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) throw new RangeError(`Invalid instant: ${iso}`)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function periodIndex(year: number, month: number): number {
  return year * 12 + month
}

/**
 * Design §13.5. Scope: non-void, non-draft invoices of periods <= P. Void invoices are excluded so a reissue
 * is counted once. Payments: not deleted, any funding source (D-12), Vietnam date >= first day of P.
 * A reconciliation mismatch is reported, never corrected.
 */
export function computeBuildingFinance(input: {
  period: { year: number, month: number }
  today: string
  invoices: ReceivableInvoice[]
  payments: ReceivablePayment[]
}): { finance: BuildingFinance | null, reconciles: boolean } {
  const { period, today } = input
  const pIndex = periodIndex(period.year, period.month)
  const periodStart = `${String(period.year).padStart(4, '0')}-${String(period.month).padStart(2, '0')}-01`

  const scope = input.invoices.filter(i =>
    !NOT_RECEIVABLE_STATUSES.includes(i.status) && periodIndex(i.periodYear, i.periodMonth) <= pIndex)
  const inPeriod = new Set(scope.filter(i => periodIndex(i.periodYear, i.periodMonth) === pIndex).map(i => i.id))
  const earlier = new Set(scope.filter(i => periodIndex(i.periodYear, i.periodMonth) < pIndex).map(i => i.id))

  let closing = 0
  let billed = 0
  let opening = 0
  let overdueVnd = 0
  let overdueCount = 0
  for (const i of scope) {
    const total = toSafeVnd(i.totalVnd)
    const balance = toSafeVnd(i.balanceVnd)
    closing += balance
    if (inPeriod.has(i.id)) billed += total
    else opening += balance
    if (isOverdueInvoice({ status: i.status, balance, overdueDate: i.overdueDate }, today)) {
      overdueVnd += balance
      overdueCount++
    }
  }

  let collected = 0
  let paymentCount = 0
  for (const p of input.payments) {
    if (p.deleted) continue
    if (!inPeriod.has(p.invoiceId) && !earlier.has(p.invoiceId)) continue
    if (vietnamDateOfInstant(p.paidAt) < periodStart) continue
    const amount = toSafeVnd(p.amountVnd)
    collected += amount
    paymentCount++
    if (earlier.has(p.invoiceId)) opening += amount
  }

  const hasActivity = inPeriod.size > 0 || paymentCount > 0 || closing !== 0 || opening !== 0
  if (!hasActivity) return { finance: null, reconciles: true }

  const finance: BuildingFinance = {
    openingBalanceVnd: opening,
    netBilledVnd: billed,
    netCollectedVnd: collected,
    closingBalanceVnd: closing,
    overdueVnd,
    overdueCount,
  }
  for (const v of Object.values(finance)) toSafeVnd(v)
  return { finance, reconciles: closing === opening + billed - collected }
}
