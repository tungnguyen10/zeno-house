import { db as serverSupabaseClient } from '../../utils/db'
import type { H3Event } from 'h3'
import type {
  BillingAccrualStatus,
  BillingPeriod,
  BillingPeriodListFilters,
  BillingPeriodOpenResult,
} from '~/types/billing'
import type { BillingPeriodStatus } from '~/utils/constants/billing'
import { mapBillingPeriod } from '~/utils/mappers/billing'
import type { Tables } from '~/types/database.types'

interface CloseAtomicRow {
  period: Tables<'billing_periods'>
  accrual_status: BillingAccrualStatus | null
  replayed: boolean
}

function throwUnissueRpcError(error: { message?: string, code?: string } | null): never {
  const message = error?.message ?? ''
  if (message.includes('BILLING_PERIOD_LOCKED') || message.includes('PERIOD_CLOSED_LOCKED')) {
    throwConflict('Kỳ đã chốt — không thể huỷ phát hành')
  }
  if (message.includes('PERIOD_NOT_FOUND')) throwNotFound('Không tìm thấy kỳ vận hành')
  if (message.includes('PERIOD_UNISSUE_OPERATION_CONFLICT')) {
    throwConflict('Mã thao tác đã được dùng cho một yêu cầu khác. Vui lòng thử lại.')
  }
  if (message.includes('PERIOD_UNISSUE_REASON_INVALID')) {
    throwValidationError('Lý do huỷ phát hành phải có ít nhất 10 ký tự')
  }
  if (error?.code === '42883' || error?.code === 'PGRST202') {
    throw createError({
      statusCode: 503,
      data: { error: { code: 'BILLING_UNISSUE_NOT_READY', message: 'Chức năng huỷ phát hành đang chờ cập nhật cơ sở dữ liệu. Vui lòng thử lại sau.' } },
    })
  }
  throwDbError(error, 'billing.periods.unissueAtomic')
}

export const BillingPeriodRepository = {
  async closeAtomic(event: H3Event, input: {
    periodId: string
    actorId: string | null
    correlationId: string
    expectedIssuedRevenue: number
    issuedProfit: number
    reserveRatePercent: number
    accrualAmount: number
  }): Promise<{ period: BillingPeriod, accrualStatus: BillingAccrualStatus | null, replayed: boolean }> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client.rpc('close_billing_period_atomic', {
      p_period_id: input.periodId,
      // Generated types mark uuid args non-null; the RPC accepts NULL for system closes.
      p_actor_id: input.actorId as string,
      p_correlation_id: input.correlationId,
      p_expected_issued_revenue: input.expectedIssuedRevenue,
      p_issued_profit: input.issuedProfit,
      p_reserve_rate_percent: input.reserveRatePercent,
      p_accrual_amount: input.accrualAmount,
    })
    if (error) throwDbError(error, 'billing.periods.closeAtomic')
    const row = data as unknown as CloseAtomicRow | null
    if (!row?.period) throwInternal(new Error('Empty period close result'), 'billing.periods.closeAtomic')
    return {
      period: mapBillingPeriod(row.period),
      accrualStatus: row.accrual_status ?? null,
      replayed: row.replayed === true,
    }
  },

  async reopenAtomic(event: H3Event, input: {
    periodId: string
    actorId: string
    reason: string
    correlationId: string
  }): Promise<BillingPeriod> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client.rpc('reopen_billing_period_atomic', {
      p_period_id: input.periodId,
      p_actor_id: input.actorId,
      p_reason: input.reason,
      p_correlation_id: input.correlationId,
    })
    if (error) throwDbError(error, 'billing.periods.reopenAtomic')
    const row = data as unknown as { period?: Tables<'billing_periods'> } | null
    if (!row?.period) throwInternal(new Error('Empty period reopen result'), 'billing.periods.reopenAtomic')
    return mapBillingPeriod(row.period)
  },
  async unissueAtomic(event: H3Event, input: {
    periodId: string
    actorId: string
    reason: string
    correlationId: string
  }): Promise<{ period: BillingPeriod, voidedCount: number, retainedCount: number, replayed: boolean }> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client.rpc('unissue_billing_period_atomic' as never, {
      p_period_id: input.periodId,
      p_actor_id: input.actorId,
      p_reason: input.reason,
      p_correlation_id: input.correlationId,
    } as never)
    if (error) throwUnissueRpcError(error)
    const row = data as unknown as {
      period?: Tables<'billing_periods'>
      voided_count?: number
      retained_count?: number
      replayed?: boolean
    } | null
    if (!row?.period) throwInternal(new Error('Empty period unissue result'), 'billing.periods.unissueAtomic')
    return {
      period: mapBillingPeriod(row.period),
      voidedCount: Number(row.voided_count ?? 0),
      retainedCount: Number(row.retained_count ?? 0),
      replayed: row.replayed === true,
    }
  },
  async openOrGetWithAudit(event: H3Event, input: {
    building_id: string
    period_year: number
    period_month: number
    actor_id: string
    source: 'api' | 'ai'
    action_plan_id?: string | null
    idempotency_key?: string | null
  }): Promise<BillingPeriodOpenResult> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client.rpc('open_or_get_billing_period_with_audit', {
      p_building_id: input.building_id,
      p_period_year: input.period_year,
      p_period_month: input.period_month,
      p_actor_id: input.actor_id,
      p_source: input.source,
      ...(input.action_plan_id && { p_action_plan_id: input.action_plan_id }),
      ...(input.idempotency_key && { p_idempotency_key: input.idempotency_key }),
    })
    if (error) throwDbError(error, 'billing.periods.openOrGetWithAudit')
    const row = data?.[0]
    if (!row) throwInternal(new Error('Empty period open result'), 'billing.periods.openOrGetWithAudit')
    return {
      period: mapBillingPeriod(row),
      created: row.created === true,
    }
  },

  async findManyByIds(event: H3Event, ids: string[]): Promise<BillingPeriod[]> {
    const unique = [...new Set(ids)]
    if (unique.length === 0) return []
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('billing_periods')
      .select('*')
      .in('id', unique)
    if (error) throwDbError(error, 'billing.periods.findManyByIds')
    return (data ?? []).map(mapBillingPeriod)
  },
  async list(event: H3Event, filters: BillingPeriodListFilters): Promise<BillingPeriod[]> {
    if (filters.buildingIds && filters.buildingIds.length === 0) return []

    const client = await serverSupabaseClient(event)
    let query = client
      .from('billing_periods')
      .select('*')
      .order('period_year', { ascending: false })
      .order('period_month', { ascending: false })
      .order('building_id', { ascending: true })

    if (filters.building_id) query = query.eq('building_id', filters.building_id)
    else if (filters.buildingIds) query = query.in('building_id', filters.buildingIds)
    if (filters.period_year !== undefined) query = query.eq('period_year', filters.period_year)
    if (filters.period_month !== undefined) query = query.eq('period_month', filters.period_month)
    if (filters.status) query = query.eq('status', filters.status)

    const { data, error } = await query
    if (error) throwDbError(error, 'billing.periods.list')
    return (data ?? []).map(mapBillingPeriod)
  },

  async findById(event: H3Event, id: string): Promise<BillingPeriod | null> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('billing_periods')
      .select('*')
      .eq('id', id)
      .maybeSingle()
    if (error) throwDbError(error, 'billing.periods.findById')
    return data ? mapBillingPeriod(data) : null
  },

  async findByBuildingPeriod(
    event: H3Event,
    buildingId: string,
    periodYear: number,
    periodMonth: number,
  ): Promise<BillingPeriod | null> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('billing_periods')
      .select('*')
      .eq('building_id', buildingId)
      .eq('period_year', periodYear)
      .eq('period_month', periodMonth)
      .maybeSingle()
    if (error) throwDbError(error, 'billing.periods.findByBuildingPeriod')
    return data ? mapBillingPeriod(data) : null
  },

  async findByBuildingPeriods(
    event: H3Event,
    keys: Array<{ buildingId: string; periodYear: number; periodMonth: number }>,
  ): Promise<Map<string, BillingPeriod>> {
    if (keys.length === 0) return new Map()
    const buildingIds = [...new Set(keys.map(key => key.buildingId))]
    const periodYears = [...new Set(keys.map(key => key.periodYear))]
    const periodMonths = [...new Set(keys.map(key => key.periodMonth))]
    const requested = new Set(keys.map(key => `${key.buildingId}:${key.periodYear}:${key.periodMonth}`))
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('billing_periods')
      .select('*')
      .in('building_id', buildingIds)
      .in('period_year', periodYears)
      .in('period_month', periodMonths)
    if (error) throwDbError(error, 'billing.periods.findByBuildingPeriods')
    const periods = (data ?? []).map(mapBillingPeriod)
    return new Map(periods
      .filter(period => requested.has(`${period.buildingId}:${period.periodYear}:${period.periodMonth}`))
      .map(period => [`${period.buildingId}:${period.periodYear}:${period.periodMonth}`, period]))
  },

  async insert(
    event: H3Event,
    input: { building_id: string; period_year: number; period_month: number; opened_by: string | null },
  ): Promise<BillingPeriod> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('billing_periods')
      .insert({
        building_id: input.building_id,
        period_year: input.period_year,
        period_month: input.period_month,
        opened_by: input.opened_by,
      })
      .select()
      .single()
    if (error) throwDbError(error, 'billing.periods.insert')
    return mapBillingPeriod(data)
  },

  async updateStatus(
    event: H3Event,
    id: string,
    status: BillingPeriodStatus,
    extras: { issued_at?: string | null; closed_at?: string | null } = {},
  ): Promise<BillingPeriod> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('billing_periods')
      .update({
        status,
        ...(extras.issued_at !== undefined && { issued_at: extras.issued_at }),
        ...(extras.closed_at !== undefined && { closed_at: extras.closed_at }),
      })
      .eq('id', id)
      .select()
      .single()
    if (error) throwDbError(error, 'billing.periods.updateStatus')
    return mapBillingPeriod(data)
  },
}
