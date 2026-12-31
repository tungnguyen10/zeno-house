import type { ReceivableInvoice, ReceivablePayment } from '~/types/finance'
import type { BillingPeriodStatus, InvoiceStatus } from '~/utils/constants/billing'
import { propertyFixture } from './buildings'

/** Source of truth: brief §5.3 and design §13.3. Do not change numbers without changing the brief. */
export const BI_AS_OF = '2026-12-19'
export const BI_AS_OF_INSTANT = '2026-12-19T03:00:00.000Z'

export type BiBuildingKey = 'vinhTan' | 'thaoDien' | 'binhThanh'

export interface BiPeriod {
  id: string
  building_id: string
  period_year: number
  period_month: number
  status: BillingPeriodStatus
}

export interface BiInvoice {
  id: string
  invoice_code: string
  billing_period_id: string
  building_id: string
  room_id: string
  room_number: string
  period_year: number
  period_month: number
  status: InvoiceStatus
  total_amount: number
  paid_amount: number
  balance_amount: number
  due_date: string
  overdue_date: string
  supersedes_invoice_id: string | null
  superseded_by_invoice_id: string | null
  tenant_name: string
  invoice_charges: Array<{ charge_type: 'rent', amount: number }>
}

export interface BiPayment {
  id: string
  invoice_id: string
  amount: number
  paid_at: string
}

const BUILDING_META: Record<BiBuildingKey, { slug: string, short: string }> = {
  vinhTan: { slug: 'vinh-tan', short: 'vinh-tan' },
  thaoDien: { slug: 'thao-dien', short: 'thao-dien' },
  binhThanh: { slug: 'binh-thanh', short: 'binh-thanh' },
}
const BUILDING_KEYS: BiBuildingKey[] = ['vinhTan', 'thaoDien', 'binhThanh']
const MONTHS = [10, 11, 12] as const
const PERIOD_STATUS: Record<number, BillingPeriodStatus> = { 10: 'closed', 11: 'closed', 12: 'collecting' }

function periodId(key: BiBuildingKey, month: number): string {
  return `bi-per-${BUILDING_META[key].short}-2026${month}`
}

const periods: BiPeriod[] = BUILDING_KEYS.flatMap(key =>
  MONTHS.map(month => ({
    id: periodId(key, month),
    building_id: propertyFixture[key].id,
    period_year: 2026,
    period_month: month,
    status: PERIOD_STATUS[month]!,
  })))

const tenantNumbers = new Map<string, number>()
function tenantName(key: BiBuildingKey, room: string): string {
  const k = `${key}:${room}`
  if (!tenantNumbers.has(k)) tenantNumbers.set(k, tenantNumbers.size + 1)
  return `Người thuê mẫu ${String(tenantNumbers.get(k)).padStart(2, '0')}`
}

interface InvoiceSpec {
  key: BiBuildingKey
  room: string
  month: number
  total: number
  paid: number
  status: InvoiceStatus
  due: string
  void?: boolean
  supersedes?: string
  supersededBy?: string
}

function invoiceId(key: BiBuildingKey, room: string, month: number, isVoid = false): string {
  return `bi-inv-${BUILDING_META[key].short}-${room}-2026${month}${isVoid ? '-void' : ''}`
}

function paidSpec(key: BiBuildingKey, room: string, month: number, total: number): InvoiceSpec {
  const due = month === 10 ? '2026-11-05' : month === 11 ? '2026-12-05' : '2026-12-25'
  return { key, room, month, total, paid: total, status: 'paid', due }
}

const specs: InvoiceSpec[] = [
  // Vĩnh Tân
  { key: 'vinhTan', room: '101', month: 10, total: 3_200_000, paid: 0, status: 'issued', due: '2026-11-05' },
  { key: 'vinhTan', room: '102', month: 12, total: 4_500_000, paid: 1_500_000, status: 'partial', due: '2026-12-25' },
  ...MONTHS.map(m => paidSpec('vinhTan', '103', m, 17_000_000)),
  // Thảo Điền
  { key: 'thaoDien', room: '103', month: 11, total: 3_500_000, paid: 0, status: 'issued', due: '2026-12-05' },
  {
    key: 'thaoDien', room: '104', month: 12, total: 3_800_000, paid: 0, status: 'void', due: '2026-12-28',
    void: true, supersededBy: invoiceId('thaoDien', '104', 12),
  },
  {
    key: 'thaoDien', room: '104', month: 12, total: 3_500_000, paid: 0, status: 'issued', due: '2026-12-28',
    supersedes: invoiceId('thaoDien', '104', 12, true),
  },
  ...[10, 11].map(m => paidSpec('thaoDien', '101', m, 15_000_000)),
  // Bình Thạnh
  { key: 'binhThanh', room: '105', month: 11, total: 2_800_000, paid: 0, status: 'issued', due: '2026-12-10' },
  { key: 'binhThanh', room: '106', month: 12, total: 2_200_000, paid: 0, status: 'issued', due: '2027-01-05' },
  ...[10, 11].map(m => paidSpec('binhThanh', '101', m, 21_000_000)),
]

function paidAtFor(spec: InvoiceSpec): string {
  if (spec.status === 'partial') return '2026-12-12T03:00:00.000Z'
  if (spec.month === 10) return '2026-10-28T03:00:00.000Z'
  if (spec.month === 11) return '2026-11-27T03:00:00.000Z'
  return '2026-12-10T03:00:00.000Z'
}

const invoices: BiInvoice[] = specs.map((spec) => {
  const building = propertyFixture[spec.key]
  const room = building.rooms.find(r => r.room_number === spec.room)
  if (!room) throw new Error(`BI fixture room ${spec.room} missing in ${building.id}`)
  const id = invoiceId(spec.key, spec.room, spec.month, spec.void)
  return {
    id,
    invoice_code: `BI-${BUILDING_META[spec.key].short.toUpperCase()}-${spec.room}-2026${spec.month}${spec.void ? '-V' : ''}`,
    billing_period_id: periodId(spec.key, spec.month),
    building_id: building.id,
    room_id: room.id,
    room_number: spec.room,
    period_year: 2026,
    period_month: spec.month,
    status: spec.status,
    total_amount: spec.total,
    paid_amount: spec.paid,
    balance_amount: spec.void ? 0 : spec.total - spec.paid,
    due_date: spec.due,
    overdue_date: spec.due,
    supersedes_invoice_id: spec.supersedes ?? null,
    superseded_by_invoice_id: spec.supersededBy ?? null,
    tenant_name: tenantName(spec.key, spec.room),
    invoice_charges: [{ charge_type: 'rent', amount: spec.total }],
  }
})

const payments: BiPayment[] = specs
  .filter(spec => spec.paid > 0)
  .map(spec => ({
    id: `bi-pay-${invoiceId(spec.key, spec.room, spec.month).slice('bi-inv-'.length)}`,
    invoice_id: invoiceId(spec.key, spec.room, spec.month, spec.void),
    amount: spec.paid,
    paid_at: paidAtFor(spec),
  }))

export const biFinanceFixture: { periods: BiPeriod[], invoices: BiInvoice[], payments: BiPayment[] } = {
  periods,
  invoices,
  payments,
}

const biLive = invoices.filter(i => i.status !== 'void')

export const BI_CANONICAL = {
  asOf: BI_AS_OF,
  occupancy: { total: 48, occupied: 42 },
  issuedVnd: 142_700_000,
  collectedVnd: 124_500_000,
  outstandingVnd: 18_200_000,
  overdueVnd: 9_500_000,
  overdueCount: 3,
  unpaidCount: 6,
  /** Exact ratio collected / issued; displays as 87,2% at one decimal (brief §5.3). */
  collectionRate: biLive.reduce((a, i) => a + i.paid_amount, 0) / biLive.reduce((a, i) => a + i.total_amount, 0),
  byBuilding: {
    vinhTan: { total: 16, occupied: 14, available: 1, maintenance: 1, collectedVnd: 52_500_000, outstandingVnd: 6_200_000, overdueVnd: 3_200_000 },
    thaoDien: { total: 12, occupied: 10, available: 2, maintenance: 0, collectedVnd: 30_000_000, outstandingVnd: 7_000_000, overdueVnd: 3_500_000 },
    binhThanh: { total: 20, occupied: 18, available: 1, maintenance: 1, collectedVnd: 42_000_000, outstandingVnd: 5_000_000, overdueVnd: 2_800_000 },
  },
} as const

export const BI_02_TARGET = {
  buildingId: 'building-vinh-tan',
  roomNumber: '101',
  period: '2026-10',
  balanceVnd: 3_200_000,
} as const

/**
 * Simulates `dashboard_source_snapshot`. `v1` keeps the SQL v1 condition (current-year periods and their invoices
 * only); `v2` (design §13.5) adds earlier-year periods that still carry payable debt, with `invoice_charges: []`
 * for invoices outside the year.
 */
export function toDashboardSnapshot(options: {
  buildings?: BiBuildingKey[]
  extraInvoices?: BiInvoice[]
  currentYear?: number
  rpc?: 'v1' | 'v2'
} = {}) {
  const keys = options.buildings ?? BUILDING_KEYS
  const currentYear = options.currentYear ?? 2026
  const version = options.rpc ?? 'v1'
  const buildingIds = new Set(keys.map(k => propertyFixture[k].id))
  const rooms = keys.flatMap(k => propertyFixture[k].rooms.map(r => ({ id: r.id, status: r.status as string, building_id: r.building_id })))
  const scoped = [...invoices.filter(i => buildingIds.has(i.building_id)), ...(options.extraInvoices ?? [])]
  const scopedPeriods = periods.filter(p => buildingIds.has(p.building_id))
  const yearPeriodIds = new Set(scopedPeriods.filter(p => p.period_year === currentYear).map(p => p.id))
  const periodYear = new Map(scopedPeriods.map(p => [p.id, p.period_year]))
  const isDebt = (i: BiInvoice) => ['issued', 'partial', 'overdue'].includes(i.status) && i.balance_amount > 0
  const inYear = (i: BiInvoice) => yearPeriodIds.has(i.billing_period_id)
  const carried = (i: BiInvoice) => version === 'v2' && !inYear(i) && (periodYear.get(i.billing_period_id) ?? currentYear) < currentYear && isDebt(i)
  const scopedInvoices = scoped.filter(i => inYear(i) || carried(i))
  const carriedPeriodIds = new Set(scopedInvoices.filter(carried).map(i => i.billing_period_id))
  const snapshotPeriods = scopedPeriods.filter(p => yearPeriodIds.has(p.id) || carriedPeriodIds.has(p.id))
  const occupied = rooms.filter(r => r.status === 'occupied').length
  return {
    buildings: keys.map(k => ({ id: propertyFixture[k].id, slug: BUILDING_META[k].slug, name: propertyFixture[k].name })),
    rooms,
    tenant_count: occupied,
    active_contract_count: occupied,
    expiring_contract_count: 0,
    urgent_contract_count: 0,
    periods: snapshotPeriods.map(p => ({ ...p, status: p.status as string })),
    invoices: scopedInvoices.map(i => ({
      billing_period_id: i.billing_period_id,
      total_amount: i.total_amount,
      paid_amount: i.paid_amount,
      balance_amount: i.balance_amount,
      status: i.status as string,
      overdue_date: i.overdue_date as string | null,
      invoice_charges: inYear(i) ? i.invoice_charges.map(c => ({ ...c })) : [],
    })),
  }
}

export interface BiBrowseRow {
  id: string
  invoice_code: string
  billing_period_id: string
  contract_id: string
  room_id: string
  tenant_id: string
  status: InvoiceStatus
  total_amount: number
  paid_amount: number
  balance_amount: number
  due_date: string
  grace_period_days: number
  overdue_date: string
  issued_at: string | null
  voided_at: string | null
  void_reason: string | null
  notes: string | null
  period_year: number
  period_month: number
  building_id: string
  building_name: string
  building_slug: string
  room_number: string
  room_floor: number
  contract_code: string
  tenant_name: string
  tenant_phone: string
}

export function toBrowseRow(invoice: BiInvoice): BiBrowseRow {
  const key = BUILDING_KEYS.find(k => propertyFixture[k].id === invoice.building_id)
  const building = key ? propertyFixture[key] : null
  return {
    id: invoice.id,
    invoice_code: invoice.invoice_code,
    billing_period_id: invoice.billing_period_id,
    contract_id: `bi-con-${invoice.room_id}`,
    room_id: invoice.room_id,
    tenant_id: `bi-ten-${invoice.room_id}`,
    status: invoice.status,
    total_amount: invoice.total_amount,
    paid_amount: invoice.paid_amount,
    balance_amount: invoice.balance_amount,
    due_date: invoice.due_date,
    grace_period_days: 0,
    overdue_date: invoice.overdue_date,
    issued_at: invoice.status === 'draft' ? null : `2026-${String(invoice.period_month).padStart(2, '0')}-01T03:00:00.000Z`,
    voided_at: invoice.status === 'void' ? '2026-12-15T03:00:00.000Z' : null,
    void_reason: invoice.status === 'void' ? 'Re-issued with corrected amount' : null,
    notes: null,
    period_year: invoice.period_year,
    period_month: invoice.period_month,
    building_id: invoice.building_id,
    building_name: building?.name ?? '',
    building_slug: key ? BUILDING_META[key].slug : '',
    room_number: invoice.room_number,
    room_floor: Number(invoice.room_number.slice(0, 1)),
    contract_code: `HD-${invoice.room_number}`,
    tenant_name: invoice.tenant_name,
    tenant_phone: '0900000000',
  }
}

/** All invoices as browse-view rows; filtering belongs to the repository query under test. */
export function toInvoiceBrowseRows(): BiBrowseRow[] {
  return invoices.map(toBrowseRow)
}

/** Expected `BuildingFinance` per building at BI_AS_OF, period 2026-12 (design §13.5). */
export const BI_FINANCE_EXPECTED: Record<BiBuildingKey, {
  openingBalanceVnd: number
  netBilledVnd: number
  netCollectedVnd: number
  closingBalanceVnd: number
  overdueVnd: number
  overdueCount: number
}> = {
  vinhTan: { openingBalanceVnd: 3_200_000, netBilledVnd: 21_500_000, netCollectedVnd: 18_500_000, closingBalanceVnd: 6_200_000, overdueVnd: 3_200_000, overdueCount: 1 },
  thaoDien: { openingBalanceVnd: 3_500_000, netBilledVnd: 3_500_000, netCollectedVnd: 0, closingBalanceVnd: 7_000_000, overdueVnd: 3_500_000, overdueCount: 1 },
  binhThanh: { openingBalanceVnd: 2_800_000, netBilledVnd: 2_200_000, netCollectedVnd: 0, closingBalanceVnd: 5_000_000, overdueVnd: 2_800_000, overdueCount: 1 },
}

/** Fixture invoices and payments of one building, mapped to the Finance rule input shapes. */
export function toReceivableInputs(key: BiBuildingKey): { invoices: ReceivableInvoice[], payments: ReceivablePayment[] } {
  const buildingId = propertyFixture[key].id
  const own = invoices.filter(i => i.building_id === buildingId)
  const ids = new Set(own.map(i => i.id))
  return {
    invoices: own.map(i => ({
      id: i.id,
      status: i.status,
      periodYear: i.period_year,
      periodMonth: i.period_month,
      totalVnd: i.total_amount,
      balanceVnd: i.balance_amount,
      overdueDate: i.overdue_date,
    })),
    payments: payments
      .filter(p => ids.has(p.invoice_id))
      .map(p => ({ invoiceId: p.invoice_id, amountVnd: p.amount, paidAt: p.paid_at, deleted: false })),
  }
}
