import { db as serverSupabaseClient } from '../utils/db'
import type { H3Event } from 'h3'
import type { InvoiceListItem, InvoiceListQuery } from '~/utils/validators/invoices'
import type { InvoiceStatus } from '~/utils/constants/billing'
import { overdueInvoiceFilter } from '~/utils/billing/overdue'
import { isUuid } from '~/utils/format/slug'

type InvoiceListRow = Record<string, unknown>

export interface InvoiceListScope {
  buildingIds?: string[]
  tenantId?: string
  contractId?: string
}

export interface InvoiceListRepositoryFilter extends InvoiceListQuery {
  today: string
  match_tenant_ids?: string[] | null
}

function relationObject(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return relationObject(value[0])
  if (value && typeof value === 'object') return value as Record<string, unknown>
  return null
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function numberValue(value: unknown): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string') return Number(value)
  return 0
}

function invoiceStatusFilter(statuses: InvoiceStatus[], today: string): string | null {
  if (statuses.length === 0) return null

  const storedStatuses = statuses.filter(status => status !== 'overdue')
  const parts: string[] = []
  if (storedStatuses.length > 0) {
    parts.push(`status.in.(${storedStatuses.join(',')})`)
  }
  if (statuses.includes('overdue')) {
    parts.push(overdueInvoiceFilter(today))
  }
  return parts.join(',')
}

const INVOICE_LIST_SELECT = `
  id,
  invoice_code,
  billing_period_id,
  contract_id,
  room_id,
  tenant_id,
  status,
  total_amount,
  paid_amount,
  balance_amount,
  due_date,
  grace_period_days,
  overdue_date,
  issued_at,
  voided_at,
  void_reason,
  notes,
  billing_periods!inner(
    id,
    building_id,
    period_year,
    period_month,
    buildings(id, name, slug)
  ),
  rooms(id, room_number),
  contracts(id, contract_code),
  tenants!inner(id, full_name, phone)
`

export function mapInvoiceListRow(row: InvoiceListRow): InvoiceListItem {
  const period = relationObject(row.billing_periods)
  const building = relationObject(period?.buildings)
  const room = relationObject(row.rooms)
  const contract = relationObject(row.contracts)
  const tenant = relationObject(row.tenants)

  return {
    id: String(row.id),
    invoice_code: String(row.invoice_code ?? ''),
    billing_period_id: String(row.billing_period_id ?? ''),
    period_year: numberValue(period?.period_year),
    period_month: numberValue(period?.period_month),
    building_id: String(period?.building_id ?? ''),
    building_name: text(building?.name),
    building_slug: text(building?.slug),
    room_id: String(row.room_id ?? ''),
    room_number: text(room?.room_number),
    contract_id: String(row.contract_id ?? ''),
    contract_code: text(contract?.contract_code),
    tenant_id: String(row.tenant_id ?? ''),
    tenant_name: text(tenant?.full_name),
    tenant_phone: text(tenant?.phone),
    total_amount: numberValue(row.total_amount),
    paid_amount: numberValue(row.paid_amount),
    balance_amount: numberValue(row.balance_amount),
    due_date: text(row.due_date),
    grace_period_days: numberValue(row.grace_period_days),
    overdue_date: text(row.overdue_date),
    status: row.status as InvoiceStatus,
    issued_at: text(row.issued_at),
    voided_at: text(row.voided_at),
    void_reason: text(row.void_reason),
    notes: text(row.notes),
  }
}

function mapInvoiceBrowseRow(row: InvoiceListRow): InvoiceListItem {
  return {
    id: String(row.id),
    invoice_code: String(row.invoice_code ?? ''),
    billing_period_id: String(row.billing_period_id ?? ''),
    period_year: numberValue(row.period_year),
    period_month: numberValue(row.period_month),
    building_id: String(row.building_id ?? ''),
    building_name: text(row.building_name),
    building_slug: text(row.building_slug),
    room_id: String(row.room_id ?? ''),
    room_number: text(row.room_number),
    contract_id: String(row.contract_id ?? ''),
    contract_code: text(row.contract_code),
    tenant_id: String(row.tenant_id ?? ''),
    tenant_name: text(row.tenant_name),
    tenant_phone: text(row.tenant_phone),
    total_amount: numberValue(row.total_amount),
    paid_amount: numberValue(row.paid_amount),
    balance_amount: numberValue(row.balance_amount),
    due_date: text(row.due_date),
    grace_period_days: numberValue(row.grace_period_days),
    overdue_date: text(row.overdue_date),
    status: row.status as InvoiceStatus,
    issued_at: text(row.issued_at),
    voided_at: text(row.voided_at),
    void_reason: text(row.void_reason),
    notes: text(row.notes),
  }
}

export const CrossPeriodInvoiceRepository = {
  async listCrossPeriod(
    event: H3Event,
    filter: InvoiceListRepositoryFilter,
    scope: InvoiceListScope = {},
    options: { exactCount?: boolean } = {},
  ): Promise<{ items: InvoiceListItem[]; total: number }> {
    if (scope.buildingIds && scope.buildingIds.length === 0) {
      return { items: [], total: 0 }
    }

    const client = await serverSupabaseClient(event)
    const { from, to } = calculatePaginationBounds(filter.page, filter.page_size)

    const invoices = client.from('invoice_browse_rows' as never)
    let query = options.exactCount === false
      ? invoices.select('*')
      : invoices.select('*', { count: 'exact' })

    if (scope.tenantId) {
      query = query.eq('tenant_id', scope.tenantId)
    }
    if (scope.contractId) {
      query = query.eq('contract_id', scope.contractId)
    }

    if (filter.building_id) {
      query = query.eq('building_id', filter.building_id)
    }
    else if (scope.buildingIds && scope.buildingIds.length > 0) {
      query = query.in('building_id', scope.buildingIds)
    }

    if (filter.period_year !== undefined) {
      query = query.eq('period_year', filter.period_year)
    }
    if (filter.period_month !== undefined) {
      query = query.eq('period_month', filter.period_month)
    }

    const statusFilter = invoiceStatusFilter(filter.status, filter.today)
    if (statusFilter) query = query.or(statusFilter)

    if (filter.tenant_search) {
      const term = filter.tenant_search.replace(/[%(),]/g, '').trim()
      if (filter.match_tenant_ids) {
        if (filter.match_tenant_ids.length === 0) return { items: [], total: 0 }
        query = query.in('tenant_id', filter.match_tenant_ids)
      }
      else if (term) {
        query = query.or(`tenant_name.ilike.%${term}%,tenant_phone.ilike.%${term}%`)
      }
    }

    const { data, error, count } = await query
      .order('period_year', { ascending: false })
      .order('period_month', { ascending: false })
      .order('building_sort_name', { ascending: true, nullsFirst: false })
      .order('building_id', { ascending: true })
      .order('room_floor', { ascending: true, nullsFirst: false })
      .order('room_sort_number', { ascending: true, nullsFirst: false })
      .order('room_number', { ascending: true, nullsFirst: false })
      .order('contract_sort_code', { ascending: true, nullsFirst: false })
      .order('contract_code', { ascending: true, nullsFirst: false })
      .order('invoice_sort_code', { ascending: true, nullsFirst: false })
      .order('invoice_code', { ascending: true, nullsFirst: false })
      .order('contract_id', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)

    if (error) throwDbError(error, 'invoices.list')
    const items = ((data ?? []) as unknown as InvoiceListRow[]).map(mapInvoiceBrowseRow)
    return { items, total: options.exactCount === false ? items.length : count ?? 0 }
  },

  async findCrossPeriodById(
    event: H3Event,
    id: string,
    scope: Pick<InvoiceListScope, 'tenantId' | 'contractId'> = {},
  ): Promise<InvoiceListItem | null> {
    const client = await serverSupabaseClient(event)
    const column = isUuid(id) ? 'id' : 'invoice_code'
    let query = client
      .from('invoices')
      .select(INVOICE_LIST_SELECT)
      .eq(column, id)

    if (scope.tenantId) query = query.eq('tenant_id', scope.tenantId)
    if (scope.contractId) query = query.eq('contract_id', scope.contractId)

    const { data, error } = await query.maybeSingle()
    if (error) throwDbError(error, 'invoices.findCrossPeriodById')
    return data ? mapInvoiceListRow(data as unknown as InvoiceListRow) : null
  },
}
