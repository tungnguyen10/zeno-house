import type { H3Event } from 'h3'
import type { DashboardSummary, BuildingRoomStats, PendingOperation, RevenueCategoryKey, RevenueCategoryAmounts } from '~/types/dashboard'
import { db } from '../../utils/db'
import { vietnamDateISO } from '../../utils/date'
import { isOverdueInvoice } from '~/utils/billing/overdue'
import { dashboardSnapshotV2Enabled } from '../../services/dashboard/flags'

function emptyRoomStats(): BuildingRoomStats {
  return { total: 0, available: 0, occupied: 0, maintenance: 0 }
}

function emptyCategoryAmounts(): RevenueCategoryAmounts {
  return { rent: 0, electricity: 0, water: 0, service: 0, other: 0 }
}

function bucketCharge(chargeType: string): RevenueCategoryKey {
  switch (chargeType) {
    case 'rent': return 'rent'
    case 'electricity': return 'electricity'
    case 'water': return 'water'
    case 'service': return 'service'
    default: return 'other'
  }
}

function periodToken(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

const TREND_WINDOW_MONTHS = 12
/** PostgREST `max_rows` silently truncates a larger page. */
const EXPIRED_CONTRACTS_PAGE_SIZE = 1000

function trendWindowStart(year: number, _month: number): { startYear: number; startMonth: number } {
  // Window covers the calendar year (Jan–Dec) of the current year
  return { startYear: year, startMonth: 1 }
}

type TrendBucket = {
  period: string
  invoiceTotal: number
  paidAmount: number
  outstandingAmount: number
  overdueAmount: number
  categories: RevenueCategoryAmounts
  byBuilding: Record<string, { invoiceTotal: number; paidAmount: number; categories: RevenueCategoryAmounts }>
}

interface DashboardSourceSnapshot {
  buildings: Array<{ id: string, slug: string, name: string }>
  rooms: Array<{ id: string, status: string, building_id: string }>
  tenant_count: number
  active_contract_count: number
  expiring_contract_count: number
  urgent_contract_count: number
  periods: Array<{ id: string, building_id: string, period_year: number, period_month: number, status: string }>
  invoices: Array<{
    billing_period_id: string
    total_amount: number | string
    paid_amount: number | string
    balance_amount: number | string
    status: string
    overdue_date: string | null
    invoice_charges: Array<{ charge_type: string, amount: number | string }>
  }>
}

function buildFullTrend(buckets: Map<string, TrendBucket>, currentYear: number, currentMonth: number): TrendBucket[] {
  const { startYear, startMonth } = trendWindowStart(currentYear, currentMonth)
  const out: TrendBucket[] = []
  let year = startYear
  let month = startMonth
  for (let i = 0; i < TREND_WINDOW_MONTHS; i++) {
    const token = periodToken(year, month)
    out.push(buckets.get(token) ?? {
      period: token,
      invoiceTotal: 0,
      paidAmount: 0,
      outstandingAmount: 0,
      overdueAmount: 0,
      categories: emptyCategoryAmounts(),
      byBuilding: {},
    })
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
  return out
}

/** Adds days to a YYYY-MM-DD string without going through the host timezone. */
function addDaysISO(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10)
}

/** Business day (Asia/Ho_Chi_Minh) every dashboard date derives from. */
export function businessClock(now = new Date()) {
  const today = vietnamDateISO(now)
  return {
    today,
    year: Number(today.slice(0, 4)),
    month: Number(today.slice(5, 7)),
    expiringSoon: addDaysISO(today, 30),
    expiringUrgent: addDaysISO(today, 7),
  }
}

export interface OverdueByBuilding {
  count: number
  amount: number
  oldestPeriod: string
  periodCount: number
}

/** Single pass over the invoices; each invoice looks its period up exactly once. */
export function aggregateOverdueByBuilding(
  invoices: ReadonlyArray<Pick<DashboardSourceSnapshot['invoices'][number], 'billing_period_id' | 'status' | 'balance_amount' | 'overdue_date'>>,
  periodById: ReadonlyMap<string, { building_id: string, period_year: number, period_month: number }>,
  today: string,
): Map<string, OverdueByBuilding> {
  const result = new Map<string, OverdueByBuilding & { periods: Set<string> }>()
  for (const invoice of invoices) {
    const period = periodById.get(invoice.billing_period_id)
    if (!period) continue
    const balance = Number(invoice.balance_amount ?? 0)
    if (!isOverdueInvoice({ status: invoice.status, balance, overdueDate: invoice.overdue_date }, today)) continue
    const token = periodToken(period.period_year, period.period_month)
    const entry = result.get(period.building_id) ?? { count: 0, amount: 0, oldestPeriod: token, periodCount: 0, periods: new Set<string>() }
    entry.count += 1
    entry.amount += balance
    if (token < entry.oldestPeriod) entry.oldestPeriod = token
    entry.periods.add(token)
    entry.periodCount = entry.periods.size
    result.set(period.building_id, entry)
  }
  return result
}

/** Raw room rows kept beside the legacy counters so the service can apply the Property rule per request. */
export type DashboardRoomRow = { building_id: string, status: string }

/** PostgREST `PGRST202` (function not in the schema cache) or Postgres `42883` (undefined function). */
function isMissingFunction(error: { code?: string } | null): boolean {
  return error?.code === 'PGRST202' || error?.code === '42883'
}

/** One warning per server instance when the flag is on but `dashboard_source_snapshot_v2` is not deployed. */
let warnedSnapshotV2Missing = false

const SEVERITY_WEIGHT: Record<PendingOperation['severity'], number> = {
  danger: 3,
  warning: 2,
  info: 1,
}

export interface ExpiredContractsByBuilding {
  count: number
  /** `YYYY-MM` of the earliest end date. */
  oldestPeriod: string
}

type DbClient = ReturnType<typeof db>

async function loadSnapshot(client: DbClient, args: Record<string, unknown>): Promise<DashboardSourceSnapshot> {
  const useSnapshotV2 = dashboardSnapshotV2Enabled()
  let { data, error } = useSnapshotV2
    ? await client.rpc('dashboard_source_snapshot_v2' as never, args as never)
    : await client.rpc('dashboard_source_snapshot' as never, args as never)
  if (error && useSnapshotV2 && isMissingFunction(error)) {
    // Flag on before the v2 migration is applied: serve v1 (prior-year debt is lost, D2) instead of failing.
    if (!warnedSnapshotV2Missing) {
      warnedSnapshotV2Missing = true
      console.warn('[dashboard] SNAPSHOT_V2_MISSING')
    }
    ;({ data, error } = await client.rpc('dashboard_source_snapshot' as never, args as never))
  }
  if (error) throwInternal(error, 'dashboard.repository.snapshot')
  return data as unknown as DashboardSourceSnapshot
}

/**
 * Contracts past their (inclusive) end date that are still `active`. Nothing expires them automatically, and
 * billing skips them from the next period on, so they need a renewal or a checkout.
 */
async function loadExpiredContracts(
  client: DbClient,
  buildingIds: string[] | null,
  today: string,
): Promise<Map<string, ExpiredContractsByBuilding>> {
  const result = new Map<string, ExpiredContractsByBuilding>()
  for (let from = 0; ; from += EXPIRED_CONTRACTS_PAGE_SIZE) {
    let query = client.from('contracts').select('building_id, end_date').eq('status', 'active').lt('end_date', today)
    if (buildingIds) query = query.in('building_id', buildingIds)
    const { data, error } = await query.order('id').range(from, from + EXPIRED_CONTRACTS_PAGE_SIZE - 1)
    if (error) throwInternal(error, 'dashboard.repository.expiredContracts')
    const rows = data ?? []
    for (const row of rows) {
      const period = row.end_date.slice(0, 7)
      const entry = result.get(row.building_id) ?? { count: 0, oldestPeriod: period }
      entry.count += 1
      if (period < entry.oldestPeriod) entry.oldestPeriod = period
      result.set(row.building_id, entry)
    }
    if (rows.length < EXPIRED_CONTRACTS_PAGE_SIZE) return result
  }
}

export const DashboardRepository = {
  async getSummary(
    event: H3Event,
    buildingIds?: string[] | null,
  ): Promise<{ summary: DashboardSummary; rooms: DashboardRoomRow[]; generatedAt: string }> {
    const client = db(event)
    const scopedBuildingIds = buildingIds ?? null

    if (scopedBuildingIds && scopedBuildingIds.length === 0) {
      const empty = businessClock()
      return {
        summary: {
          buildings: { total: 0 },
          rooms: emptyRoomStats(),
          tenants: { total: 0 },
          contracts: { active: 0, expired: 0, expiringSoon: 0, expiringUrgent: 0 },
          billing: {
            currentMonth: {
              period: periodToken(empty.year, empty.month),
              invoiceTotal: 0,
              paidAmount: 0,
              outstandingAmount: 0,
              overdueAmount: 0,
              collectionRate: 0,
            },
          },
          buildingBreakdown: [],
          billingTrend: buildFullTrend(new Map(), empty.year, empty.month),
          revenueBreakdown: { totalIssued: 0, totalPaid: 0, categories: [] },
          pendingOperations: [],
        },
        rooms: [],
        generatedAt: new Date().toISOString(),
      }
    }

    const clock = businessClock()
    const currentYear = clock.year
    const currentMonth = clock.month
    const currentPeriod = periodToken(currentYear, currentMonth)
    const today = clock.today
    const expiringSoonDate = clock.expiringSoon
    const expiringUrgentDate = clock.expiringUrgent
    const { startYear, startMonth } = trendWindowStart(currentYear, currentMonth)

    const args = {
      p_building_ids: scopedBuildingIds,
      p_current_year: currentYear,
      p_current_month: currentMonth,
      p_today: today,
      p_expiring_soon: expiringSoonDate,
      p_expiring_urgent: expiringUrgentDate,
    }
    const [snapshot, expiredByBuilding] = await Promise.all([
      loadSnapshot(client, args),
      loadExpiredContracts(client, scopedBuildingIds, today),
    ])
    const buildings = snapshot.buildings ?? []
    const allRooms = snapshot.rooms ?? []
    const allPeriods = snapshot.periods ?? []
    const allInvoices = snapshot.invoices ?? []

    // Aggregate global room stats
    const roomStats: BuildingRoomStats = allRooms.reduce((acc, room) => {
      acc.total++
      if (room.status === 'available') acc.available++
      else if (room.status === 'occupied') acc.occupied++
      else if (room.status === 'maintenance') acc.maintenance++
      return acc
    }, emptyRoomStats())

    // Aggregate per-building room stats
    const roomsByBuilding = new Map<string, BuildingRoomStats>()
    for (const room of allRooms) {
      if (!roomsByBuilding.has(room.building_id)) {
        roomsByBuilding.set(room.building_id, emptyRoomStats())
      }
      const stats = roomsByBuilding.get(room.building_id)!
      stats.total++
      if (room.status === 'available') stats.available++
      else if (room.status === 'occupied') stats.occupied++
      else if (room.status === 'maintenance') stats.maintenance++
    }

    const buildingBreakdown = buildings.map((b) => ({
      id: b.id,
      slug: b.slug,
      name: b.name,
      rooms: roomsByBuilding.get(b.id) ?? emptyRoomStats(),
      isQa: false, // set by DashboardService from the resolved scope
    }))

    const currentPeriodIds = new Set(
      allPeriods
        .filter(p => p.period_year === currentYear && p.period_month === currentMonth)
        .map(p => p.id),
    )
    const periodById = new Map(allPeriods.map(p => [p.id, p]))
    const buildingById = new Map(buildings.map(b => [b.id, b]))

    let invoiceTotal = 0
    let paidAmount = 0
    let outstandingAmount = 0
    let overdueAmount = 0
    let windowIssuedTotal = 0
    let windowPaidTotal = 0
    const trendByPeriod = new Map<string, TrendBucket>()
    const revenueByCategory = new Map<RevenueCategoryKey, number>()
    const windowStartToken = startYear * 12 + startMonth
    const windowEndToken = windowStartToken + TREND_WINDOW_MONTHS - 1

    for (const invoice of allInvoices) {
      if (invoice.status === 'void') continue
      const period = periodById.get(invoice.billing_period_id)
      if (!period) continue
      const periodTokenNum = period.period_year * 12 + period.period_month
      if (periodTokenNum < windowStartToken || periodTokenNum > windowEndToken) continue
      const token = periodToken(period.period_year, period.period_month)
      const trend = trendByPeriod.get(token) ?? {
        period: token,
        invoiceTotal: 0,
        paidAmount: 0,
        outstandingAmount: 0,
        overdueAmount: 0,
        categories: emptyCategoryAmounts(),
        byBuilding: {},
      }
      const total = Number(invoice.total_amount ?? 0)
      const paid = Number(invoice.paid_amount ?? 0)
      const balance = Number(invoice.balance_amount ?? 0)
      const isOverdue = isOverdueInvoice({ status: invoice.status, balance, overdueDate: invoice.overdue_date }, today)

      trend.invoiceTotal += total
      trend.paidAmount += paid
      trend.outstandingAmount += balance
      if (isOverdue) trend.overdueAmount += balance

      const buildingBucket = trend.byBuilding[period.building_id] ?? {
        invoiceTotal: 0,
        paidAmount: 0,
        categories: emptyCategoryAmounts(),
      }
      buildingBucket.invoiceTotal += total
      buildingBucket.paidAmount += paid
      trend.byBuilding[period.building_id] = buildingBucket

      trendByPeriod.set(token, trend)

      windowIssuedTotal += total
      windowPaidTotal += paid

      const charges = (invoice as { invoice_charges?: { charge_type: string; amount: number | string }[] }).invoice_charges ?? []
      for (const charge of charges) {
        const key = bucketCharge(charge.charge_type)
        const amount = Number(charge.amount ?? 0)
        revenueByCategory.set(key, (revenueByCategory.get(key) ?? 0) + amount)
        trend.categories[key] += amount
        buildingBucket.categories[key] += amount
      }

      if (currentPeriodIds.has(invoice.billing_period_id)) {
        invoiceTotal += total
        paidAmount += paid
        outstandingAmount += balance
        if (isOverdue) overdueAmount += balance
      }
    }

    const categoryOrder: RevenueCategoryKey[] = ['rent', 'electricity', 'water', 'service', 'other']
    const revenueCategories = categoryOrder
      .map((key) => ({ key, amount: revenueByCategory.get(key) ?? 0 }))
      .filter(entry => entry.amount > 0)

    const collectionRate = invoiceTotal === 0
      ? 0
      : Math.round((paidAmount / invoiceTotal) * 10000) / 10000

    const pendingOperations: DashboardSummary['pendingOperations'] = []
    for (const period of allPeriods) {
      if (period.period_year !== currentYear || period.period_month !== currentMonth) continue
      const building = buildingById.get(period.building_id)
      if (!building) continue
      const buildingRef = { id: building.id, slug: building.slug, name: building.name }
      if (period.status === 'draft' || period.status === 'readings') {
        pendingOperations.push({
          type: 'missing_readings',
          building: buildingRef,
          period: currentPeriod,
          count: 1,
          severity: 'warning',
        })
      }
      if (period.status === 'review') {
        pendingOperations.push({
          type: 'unissued_invoices',
          building: buildingRef,
          period: currentPeriod,
          count: 1,
          severity: 'info',
        })
      }
    }

    const overdueByBuilding = aggregateOverdueByBuilding(allInvoices, periodById, today)
    for (const building of buildings) {
      const overdue = overdueByBuilding.get(building.id)
      if (!overdue) continue
      pendingOperations.push({
        type: 'overdue_invoices',
        building: { id: building.id, slug: building.slug, name: building.name },
        period: overdue.oldestPeriod,
        periodCount: overdue.periodCount,
        count: overdue.count,
        severity: 'danger',
        amount: overdue.amount,
      })
    }

    for (const building of buildings) {
      const expired = expiredByBuilding.get(building.id)
      if (!expired) continue
      pendingOperations.push({
        type: 'expired_contracts',
        building: { id: building.id, slug: building.slug, name: building.name },
        period: expired.oldestPeriod,
        count: expired.count,
        severity: 'danger',
      })
    }

    pendingOperations.sort((a, b) => {
      const sev = SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity]
      if (sev !== 0) return sev
      const amt = (b.amount ?? 0) - (a.amount ?? 0)
      if (amt !== 0) return amt
      const per = b.period.localeCompare(a.period)
      if (per !== 0) return per
      return a.building.name.localeCompare(b.building.name)
    })

    const summary: DashboardSummary = {
      buildings: { total: buildings.length },
      rooms: roomStats,
      tenants: { total: Number(snapshot.tenant_count ?? 0) },
      contracts: {
        active: Number(snapshot.active_contract_count ?? 0),
        expired: [...expiredByBuilding.values()].reduce((total, entry) => total + entry.count, 0),
        expiringSoon: Number(snapshot.expiring_contract_count ?? 0),
        expiringUrgent: Number(snapshot.urgent_contract_count ?? 0),
      },
      billing: {
        currentMonth: {
          period: currentPeriod,
          invoiceTotal,
          paidAmount,
          outstandingAmount,
          overdueAmount,
          collectionRate,
        },
      },
      buildingBreakdown,
      billingTrend: buildFullTrend(trendByPeriod, currentYear, currentMonth),
      revenueBreakdown: {
        totalIssued: windowIssuedTotal,
        totalPaid: windowPaidTotal,
        categories: revenueCategories,
      },
      pendingOperations,
    }

    const rooms: DashboardRoomRow[] = allRooms.map(room => ({ building_id: room.building_id, status: room.status }))

    return { summary, rooms, generatedAt: new Date().toISOString() }
  },
}
