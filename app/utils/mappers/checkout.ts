import type { CheckoutBundle, CheckoutDepositShortfallAck, CheckoutPreview } from '~/types/checkout'
import { calculateCheckoutTotals } from '~/utils/checkout'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// D-11: validates the optional deposit-reconciliation keys when present (older bundles deployed
// before the migration that adds them omit the keys entirely, which is also valid).
function assertDepositReconciliation(row: {
  depositAgreed?: unknown
  depositReceived?: unknown
  depositShortfall?: unknown
  depositShortfallAck?: unknown
}): void {
  for (const key of ['depositAgreed', 'depositReceived', 'depositShortfall'] as const) {
    const value = row[key]
    if (value === undefined) continue
    if (!Number.isSafeInteger(value) || (value as number) < 0) throw new Error(`Invalid checkout deposit reconciliation field: ${key}`)
  }
  const ack = row.depositShortfallAck
  if (ack === undefined || ack === null) return
  if (typeof ack !== 'object') throw new Error('Invalid checkout deposit shortfall acknowledgement')
  const { amount, reason, acknowledgedBy, createdAt } = ack as Record<keyof CheckoutDepositShortfallAck, unknown>
  if (!Number.isSafeInteger(amount) || (amount as number) <= 0) throw new Error('Invalid checkout deposit shortfall acknowledgement amount')
  if (typeof reason !== 'string' || reason.trim().length === 0) throw new Error('Invalid checkout deposit shortfall acknowledgement reason')
  if (typeof acknowledgedBy !== 'string' || !UUID_RE.test(acknowledgedBy)) throw new Error('Invalid checkout deposit shortfall acknowledgement actor')
  if (typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt))) throw new Error('Invalid checkout deposit shortfall acknowledgement date')
}

export function mapCheckoutPreview(value: unknown): CheckoutPreview {
  const row = value as CheckoutPreview
  if (!row || !Array.isArray(row.charges) || !Array.isArray(row.invoices) || !Array.isArray(row.blockers)) {
    throw new Error('Invalid checkout preview response')
  }
  assertDepositReconciliation(row)
  if (row.blockers.includes('CHECKOUT_NEGATIVE_FINAL_TOTAL')) return row
  // Narrow to the four ledger inputs only — the full row also carries arrays/strings
  // (charges, invoices, snapshotHash, ...) that would fail the integer check below.
  const totals = calculateCheckoutTotals({
    depositHeld: row.depositHeld,
    creditHeld: row.creditHeld,
    existingDebt: row.existingDebt,
    finalChargesTotal: row.finalChargesTotal,
  })
  for (const key of ['totalDue', 'creditApplied', 'depositApplied', 'refundDue', 'additionalDue'] as const) {
    if (row[key] !== totals[key]) throw new Error(`Inconsistent checkout total: ${key}`)
  }
  if (row.charges.reduce((sum, line) => sum + line.amount, 0) !== row.finalChargesTotal) {
    throw new Error('Inconsistent checkout charge total')
  }
  return row
}

export function mapCheckoutBundle(value: unknown): Omit<CheckoutBundle, 'enabled'> {
  const row = value as Omit<CheckoutBundle, 'enabled'>
  if (!row || !Array.isArray(row.refunds) || !Array.isArray(row.sources)
    || !Number.isSafeInteger(row.depositHeld) || row.depositHeld < 0
    || !Number.isSafeInteger(row.creditHeld) || row.creditHeld < 0) {
    throw new Error('Invalid checkout response')
  }
  assertDepositReconciliation(row)
  if (row.statement) mapCheckoutPreview(row.statement.preview)
  return row
}
