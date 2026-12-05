import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ProfitAllocation, ProfitDistribution, ProfitSharePlan, ProfitShareholder } from '~/types/profit-sharing'
import type {
  ProfitAllocationLockInput,
  ProfitDistributionCreateInput,
  ProfitDistributionVoidInput,
  ProfitSharePlanSaveInput,
} from '~/utils/validators/profit-sharing'
import {
  mapProfitAllocation,
  mapProfitDistribution,
  mapProfitSharePlan,
  mapProfitShareholder,
  type ProfitAllocationLineRow,
  type ProfitAllocationRow,
  type ProfitDistributionRow,
  type ProfitSharePlanLineRow,
  type ProfitSharePlanRow,
  type ProfitShareholderRow,
} from '~/utils/mappers/profit-sharing'
import { db } from '../utils/db'

type LockPayload = ProfitAllocationLockInput & {
  profit_basis: number
  basis: Record<string, number | null>
  expected_closed_at: string
}
type DistributionArgs =
  | { p_action: 'create', p_distribution_id: null, p_payload: ProfitDistributionCreateInput, p_actor_id: string }
  | { p_action: 'void', p_distribution_id: string, p_payload: ProfitDistributionVoidInput, p_actor_id: string }

type PlanRow = ProfitSharePlanRow & { building_id: string, voided_at: string | null }
type PlanLineRow = ProfitSharePlanLineRow & { plan_id: string }
type AllocationRow = ProfitAllocationRow & { building_id: string, period_year: number, period_month: number }
type AllocationLineRow = ProfitAllocationLineRow & { allocation_id: string }
type DistributionRow = ProfitDistributionRow & { building_id: string, period_year: number, period_month: number }
type ShareholderRow = ProfitShareholderRow & { building_id: string }
// A mapped type (not an interface) satisfies the client's Record<string, unknown> row constraint.
type Table<Row> = { Row: { [K in keyof Row]: Row[K] }, Insert: never, Update: never, Relationships: [] }
type PlanResult = PlanRow & { lines: ProfitSharePlanLineRow[] }
type AllocationResult = AllocationRow & { lines: ProfitAllocationLineRow[] }

// The generated cloud schema can be refreshed after migration rollout.
type ProfitSharingDatabase = {
  public: {
    Tables: {
      building_profit_shareholders: Table<ShareholderRow>
      building_profit_share_plans: Table<PlanRow>
      building_profit_share_plan_lines: Table<PlanLineRow>
      building_profit_allocations: Table<AllocationRow>
      building_profit_allocation_lines: Table<AllocationLineRow>
      building_profit_distributions: Table<DistributionRow>
    }
    Views: Record<never, never>
    Functions: {
      save_profit_share_plan: { Args: { p_actor_id: string, p_payload: ProfitSharePlanSaveInput }, Returns: unknown }
      lock_profit_allocation: { Args: { p_actor_id: string, p_payload: LockPayload }, Returns: unknown }
      mutate_profit_distribution: { Args: DistributionArgs, Returns: unknown }
    }
  }
}

function client(event: H3Event) {
  return db(event) as unknown as SupabaseClient<ProfitSharingDatabase>
}

const CONFLICTS: Record<string, string> = {
  PROFIT_SHARE_RATIO_TOTAL: 'Tổng tỷ lệ phải bằng 100%.',
  PROFIT_SHARE_PERIOD_ALLOCATED: 'Tháng này hoặc một tháng sau đó đã chốt số chia, nên không đổi được tỷ lệ áp dụng từ tháng này.',
  PROFIT_SHARE_REPORT_OPEN: 'Báo cáo tháng đang mở. Cần chốt lại báo cáo và chốt lại số chia trước khi ghi nhận.',
  PROFIT_SHARE_REPORT_CHANGED: 'Số liệu tháng đã thay đổi sau khi chốt số chia. Tải lại và chốt lại số chia.',
  PROFIT_SHARE_NO_PLAN: 'Chưa có tỷ lệ chia áp dụng cho tháng này.',
  PROFIT_SHARE_ALREADY_ALLOCATED: 'Tháng này đã chốt số chia. Nhập lý do để chốt lại.',
  PROFIT_SHARE_HAS_DISTRIBUTIONS: 'Đã ghi nhận khoản chi cho tháng này. Hủy các khoản chi trước khi chốt lại.',
  PROFIT_SHARE_NOT_ALLOCATED: 'Tháng này chưa chốt số chia.',
  PROFIT_SHARE_OVER_DISTRIBUTED: 'Số tiền vượt phần còn lại của người nhận.',
  PROFIT_SHARE_VOIDED: 'Khoản chi đã được hủy trước đó.',
  PROFIT_SHARE_OPERATION_CONFLICT: 'Mã thao tác đã được dùng cho một thao tác khác.',
}

export function throwProfitShareError(error: { message: string }, context: string): never {
  const reason = error.message
  if (Object.hasOwn(CONFLICTS, reason)) throwConflict(CONFLICTS[reason]!, { reason })
  if (reason === 'PROFIT_SHARE_FORBIDDEN') throwForbidden('Không có quyền thao tác chia lợi nhuận của tòa nhà này')
  if (reason === 'PROFIT_SHARE_NOT_FOUND' || reason === 'PROFIT_SHARE_SHAREHOLDER_NOT_FOUND') {
    throwNotFound('Không tìm thấy tòa nhà, người nhận hoặc khoản chi')
  }
  if (reason === 'PROFIT_SHARE_INVALID') throwValidationError('Dữ liệu chia lợi nhuận không hợp lệ')
  throwDbError(error, context)
}

function nameMap(shareholders: ProfitShareholder[]): Map<string, string> {
  return new Map(shareholders.map(item => [item.id, item.displayName]))
}

function requireResult<T>(data: T | null, context: string): T {
  if (!data) throwInternal(new Error('Missing profit sharing result'), context)
  return data
}

export const ProfitSharingRepository = {
  async listShareholders(event: H3Event, buildingId: string): Promise<ProfitShareholder[]> {
    const { data, error } = await client(event).from('building_profit_shareholders')
      .select('*')
      .eq('building_id', buildingId)
      .order('display_name', { ascending: true })
    if (error) throwDbError(error, 'profitSharing.listShareholders')
    return (data ?? []).map(mapProfitShareholder)
  },

  async findEffectivePlan(event: H3Event, buildingId: string, year: number, month: number): Promise<ProfitSharePlan | null> {
    const { data, error } = await client(event).from('building_profit_share_plans')
      .select('*')
      .eq('building_id', buildingId)
      .is('voided_at', null)
      .or(`effective_year.lt.${year},and(effective_year.eq.${year},effective_month.lte.${month})`)
      .order('effective_year', { ascending: false })
      .order('effective_month', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throwDbError(error, 'profitSharing.findEffectivePlan')
    if (!data) return null
    const { data: lines, error: linesError } = await client(event).from('building_profit_share_plan_lines')
      .select('*').eq('plan_id', data.id)
    if (linesError) throwDbError(linesError, 'profitSharing.findEffectivePlan.lines')
    return mapProfitSharePlan(data, lines ?? [], nameMap(await this.listShareholders(event, buildingId)))
  },

  async listAllocations(event: H3Event, buildingId: string, year: number, month: number): Promise<ProfitAllocation[]> {
    const { data, error } = await client(event).from('building_profit_allocations')
      .select('*')
      .eq('building_id', buildingId)
      .eq('period_year', year)
      .eq('period_month', month)
      .order('superseded_at', { ascending: false, nullsFirst: true })
      .order('created_at', { ascending: false })
    if (error) throwDbError(error, 'profitSharing.listAllocations')
    const rows = data ?? []
    if (!rows.length) return []
    const { data: lines, error: linesError } = await client(event).from('building_profit_allocation_lines')
      .select('*').in('allocation_id', rows.map(row => row.id))
    if (linesError) throwDbError(linesError, 'profitSharing.listAllocations.lines')
    const names = nameMap(await this.listShareholders(event, buildingId))
    return rows.map(row => mapProfitAllocation(row, (lines ?? []).filter(line => line.allocation_id === row.id), names))
  },

  async findLatestAllocatedPeriod(event: H3Event, buildingId: string): Promise<{ year: number, month: number } | null> {
    const { data, error } = await client(event).from('building_profit_allocations')
      .select('period_year, period_month')
      .eq('building_id', buildingId)
      .is('superseded_at', null)
      .order('period_year', { ascending: false })
      .order('period_month', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throwDbError(error, 'profitSharing.findLatestAllocatedPeriod')
    return data ? { year: data.period_year, month: data.period_month } : null
  },

  async listDistributions(event: H3Event, buildingId: string, year: number, month: number): Promise<ProfitDistribution[]> {
    const { data, error } = await client(event).from('building_profit_distributions')
      .select('*')
      .eq('building_id', buildingId)
      .eq('period_year', year)
      .eq('period_month', month)
      .order('created_at', { ascending: false })
    if (error) throwDbError(error, 'profitSharing.listDistributions')
    const names = nameMap(await this.listShareholders(event, buildingId))
    return (data ?? []).map(row => mapProfitDistribution(row, names))
  },

  async findDistribution(event: H3Event, id: string): Promise<{ id: string, buildingId: string } | null> {
    const { data, error } = await client(event).from('building_profit_distributions')
      .select('id, building_id').eq('id', id).maybeSingle()
    if (error) throwDbError(error, 'profitSharing.findDistribution')
    return data ? { id: data.id, buildingId: data.building_id } : null
  },

  async savePlan(event: H3Event, actorId: string, input: ProfitSharePlanSaveInput): Promise<ProfitSharePlan> {
    const { data, error } = await client(event).rpc('save_profit_share_plan', { p_actor_id: actorId, p_payload: input })
    if (error) throwProfitShareError(error, 'profitSharing.savePlan')
    const plan = requireResult(data as PlanResult | null, 'profitSharing.savePlan')
    return mapProfitSharePlan(plan, plan.lines ?? [], nameMap(await this.listShareholders(event, input.building_id)))
  },

  async lockAllocation(event: H3Event, actorId: string, payload: LockPayload): Promise<ProfitAllocation> {
    const { data, error } = await client(event).rpc('lock_profit_allocation', { p_actor_id: actorId, p_payload: payload })
    if (error) throwProfitShareError(error, 'profitSharing.lockAllocation')
    const allocation = requireResult(data as AllocationResult | null, 'profitSharing.lockAllocation')
    return mapProfitAllocation(allocation, allocation.lines ?? [], nameMap(await this.listShareholders(event, payload.building_id)))
  },

  async mutateDistribution(event: H3Event, args: DistributionArgs): Promise<ProfitDistribution> {
    const { data, error } = await client(event).rpc('mutate_profit_distribution', args)
    if (error) throwProfitShareError(error, 'profitSharing.mutateDistribution')
    const row = requireResult(data as DistributionRow | null, 'profitSharing.mutateDistribution')
    return mapProfitDistribution(row, nameMap(await this.listShareholders(event, row.building_id)))
  },
}
