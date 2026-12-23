import type { H3Event } from 'h3'
import type { ReceivableInvoice, ReceivablePayment } from '~/types/finance'
import {
  mapReceivableInvoiceRow,
  mapReceivablePaymentRow,
  type ReceivableInvoiceRow,
  type ReceivablePaymentRow,
} from '~/utils/mappers/finance'
import { db } from '../../utils/db'
import { throwDbError } from '../../utils/errors'

const INVOICE_COLUMNS = 'id,status,total_amount,balance_amount,overdue_date,period_year,period_month'
const PAYMENT_COLUMNS = 'invoice_id,amount,paid_at,deleted_at,invoices!inner(status,billing_periods!inner(building_id,period_year,period_month))'

export const BuildingReceivablesRepository = {
  /** Issued, partial, paid and overdue invoices of periods <= P that still owe money or belong to P. */
  async listInvoices(
    event: H3Event,
    input: { buildingId: string, period: { year: number, month: number } },
  ): Promise<ReceivableInvoice[]> {
    const { year, month } = input.period
    const { data, error } = await db(event)
      .from('invoice_browse_rows')
      .select(INVOICE_COLUMNS)
      .eq('building_id', input.buildingId)
      .in('status', ['issued', 'partial', 'paid', 'overdue'])
      .or(`period_year.lt.${year},and(period_year.eq.${year},period_month.lte.${month})`)
      .or(`balance_amount.gt.0,and(period_year.eq.${year},period_month.eq.${month})`)
    if (error) throwDbError(error, 'finance.receivables.invoices')
    return ((data ?? []) as unknown as ReceivableInvoiceRow[]).map(mapReceivableInvoiceRow)
  },

  /**
   * Live payments since `fromInstant` for the building. No funding_source filter: deposit and credit
   * offsets count as collected (D-12).
   */
  async listPaymentsSince(
    event: H3Event,
    input: { buildingId: string, fromInstant: string },
  ): Promise<ReceivablePayment[]> {
    const { data, error } = await db(event)
      .from('invoice_payments')
      .select(PAYMENT_COLUMNS)
      .eq('invoices.billing_periods.building_id', input.buildingId)
      .is('deleted_at', null)
      .neq('invoices.status', 'void')
      .gte('paid_at', input.fromInstant)
    if (error) throwDbError(error, 'finance.receivables.payments')
    return ((data ?? []) as unknown as ReceivablePaymentRow[]).map(mapReceivablePaymentRow)
  },
}
