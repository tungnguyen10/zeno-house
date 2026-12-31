/** Statuses that still carry a payable balance; an overdue invoice is always one of these. */
export const PAYABLE_INVOICE_STATUSES = ['issued', 'partial', 'overdue'] as const

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * The single overdue rule shared by list filter, status badge, tenant portal and dashboard:
 * a payable invoice with a balance whose overdue date is strictly before `today` (YYYY-MM-DD).
 */
export function isOverdueInvoice(
  input: { status: string, balance: number, overdueDate: string | null },
  today: string,
): boolean {
  return (PAYABLE_INVOICE_STATUSES as readonly string[]).includes(input.status)
    && input.balance > 0
    && input.overdueDate !== null
    && input.overdueDate < today
}

/** PostgREST `or` branch equivalent of `isOverdueInvoice`, for the invoice browse view. */
export function overdueInvoiceFilter(today: string): string {
  if (!ISO_DATE.test(today)) throw new RangeError(`today must be YYYY-MM-DD, got "${today}"`)
  return `and(status.in.(${PAYABLE_INVOICE_STATUSES.join(',')}),overdue_date.lt.${today},balance_amount.gt.0)`
}
