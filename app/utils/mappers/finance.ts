import type {
  ReceivableInvoice,
  ReceivablePayment,
  ScopedReceivableInvoice,
  ScopedReceivablePayment,
} from '~/types/finance'

const INTEGER_STRING = /^-?\d+$/

/** Accepts a safe integer or an integer string; anything else (floats, NaN, null, unsafe) throws. */
export function toSafeVnd(value: unknown): number {
  const n = typeof value === 'number'
    ? value
    : typeof value === 'string' && INTEGER_STRING.test(value) ? Number(value) : Number.NaN
  if (!Number.isSafeInteger(n)) throw new RangeError(`Not a safe integer VND amount: ${String(value)}`)
  return n
}

export interface ReceivableInvoiceRow {
  id: string
  status: string
  total_amount: unknown
  balance_amount: unknown
  overdue_date: string | null
  period_year: number
  period_month: number
}

export interface ReceivablePaymentRow {
  invoice_id: string
  amount: unknown
  paid_at: string
  deleted_at: string | null
  invoices?: { status: string, billing_periods: { period_year: number, period_month: number } | null } | null
}

export function mapReceivableInvoiceRow(row: ReceivableInvoiceRow): ReceivableInvoice {
  return {
    id: row.id,
    status: row.status,
    periodYear: row.period_year,
    periodMonth: row.period_month,
    totalVnd: toSafeVnd(row.total_amount),
    balanceVnd: toSafeVnd(row.balance_amount),
    overdueDate: row.overdue_date,
  }
}

export function mapReceivablePaymentRow(row: ReceivablePaymentRow): ReceivablePayment {
  return {
    invoiceId: row.invoice_id,
    amountVnd: toSafeVnd(row.amount),
    paidAt: row.paid_at,
    deleted: row.deleted_at !== null,
    invoicePeriodYear: row.invoices?.billing_periods?.period_year,
    invoicePeriodMonth: row.invoices?.billing_periods?.period_month,
    invoiceStatus: row.invoices?.status,
  }
}

export interface ScopedReceivableInvoiceRow extends ReceivableInvoiceRow {
  invoice_code: string | null
  building_id: string
  building_slug: string | null
  building_name: string | null
  room_id: string | null
  room_number: string | null
  due_date: string | null
}

export interface ScopedReceivablePaymentRow extends ReceivablePaymentRow {
  invoices: { status: string, billing_periods: { building_id: string, period_year: number, period_month: number } }
}

export function mapScopedReceivableInvoiceRow(row: ScopedReceivableInvoiceRow): ScopedReceivableInvoice {
  return {
    ...mapReceivableInvoiceRow(row),
    invoiceCode: row.invoice_code,
    buildingId: row.building_id,
    buildingSlug: row.building_slug ?? row.building_id,
    buildingName: row.building_name ?? '',
    roomId: row.room_id,
    roomNumber: row.room_number,
    dueDate: row.due_date,
  }
}

export function mapScopedReceivablePaymentRow(row: ScopedReceivablePaymentRow): ScopedReceivablePayment {
  return { ...mapReceivablePaymentRow(row), buildingId: row.invoices.billing_periods.building_id }
}
