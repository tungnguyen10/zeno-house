import type { H3Event } from 'h3'
import type {
  ReceivableInvoice,
  ReceivablePayment,
  ScopedReceivableInvoice,
  ScopedReceivablePayment,
} from '~/types/finance'
import {
  mapReceivableInvoiceRow,
  mapReceivablePaymentRow,
  mapScopedReceivableInvoiceRow,
  mapScopedReceivablePaymentRow,
  type ReceivableInvoiceRow,
  type ReceivablePaymentRow,
  type ScopedReceivableInvoiceRow,
  type ScopedReceivablePaymentRow,
} from '~/utils/mappers/finance'
import { db } from '../../utils/db'
import { throwDbError } from '../../utils/errors'

const INVOICE_COLUMNS = 'id,status,total_amount,balance_amount,overdue_date,period_year,period_month'
const PAYMENT_COLUMNS = 'invoice_id,amount,paid_at,deleted_at,invoices!inner(status,billing_periods!inner(building_id,period_year,period_month))'

const SCOPED_INVOICE_COLUMNS = `${INVOICE_COLUMNS},invoice_code,building_id,building_slug,building_name,room_id,room_number,due_date`

/** PostgREST returns at most 1,000 rows, so the scope queries read page by page. */
const PAGE_SIZE = 1000
/** Keeps the `in.(...)` list of UUIDs well under URL length limits. */
const BUILDING_CHUNK = 100

async function readAllPages<T>(read: (from: number, to: number) => Promise<T[]>): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const page = await read(from, from + PAGE_SIZE - 1)
    rows.push(...page)
    if (page.length < PAGE_SIZE) return rows
  }
}

/** `null` = every building: one read without a building filter. An empty list reads nothing. */
async function readByBuilding<T>(ids: string[] | null, read: (chunk: string[] | null) => Promise<T[]>): Promise<T[]> {
  if (ids === null) return read(null)
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += BUILDING_CHUNK) chunks.push(ids.slice(i, i + BUILDING_CHUNK))
  return (await Promise.all(chunks.map(read))).flat()
}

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

  /** `listInvoices` for many buildings (`null` = all), with building and room but no tenant columns. */
  async listInvoicesInScope(
    event: H3Event,
    input: { buildingIds: string[] | null, period: { year: number, month: number } },
  ): Promise<ScopedReceivableInvoice[]> {
    const { year, month } = input.period
    const rows = await readByBuilding(input.buildingIds, chunk => readAllPages(async (from, to) => {
      let query = db(event)
        .from('invoice_browse_rows')
        .select(SCOPED_INVOICE_COLUMNS)
        .in('status', ['issued', 'partial', 'paid', 'overdue'])
        .or(`period_year.lt.${year},and(period_year.eq.${year},period_month.lte.${month})`)
        .or(`balance_amount.gt.0,and(period_year.eq.${year},period_month.eq.${month})`)
      if (chunk) query = query.in('building_id', chunk)
      const { data, error } = await query.order('id').range(from, to)
      if (error) throwDbError(error, 'finance.receivables.scope.invoices')
      return (data ?? []) as unknown as ScopedReceivableInvoiceRow[]
    }))
    return rows.map(mapScopedReceivableInvoiceRow)
  },

  /** `listPaymentsSince` for many buildings (`null` = all). */
  async listPaymentsInScopeSince(
    event: H3Event,
    input: { buildingIds: string[] | null, fromInstant: string },
  ): Promise<ScopedReceivablePayment[]> {
    const rows = await readByBuilding(input.buildingIds, chunk => readAllPages(async (from, to) => {
      let query = db(event)
        .from('invoice_payments')
        .select(PAYMENT_COLUMNS)
        .is('deleted_at', null)
        .neq('invoices.status', 'void')
        .gte('paid_at', input.fromInstant)
      if (chunk) query = query.in('invoices.billing_periods.building_id', chunk)
      const { data, error } = await query.order('id').range(from, to)
      if (error) throwDbError(error, 'finance.receivables.scope.payments')
      return (data ?? []) as unknown as ScopedReceivablePaymentRow[]
    }))
    return rows.map(mapScopedReceivablePaymentRow)
  },
}
