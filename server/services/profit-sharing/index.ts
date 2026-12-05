import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { Building } from '~/types/buildings'
import type { ProfitAllocation, ProfitDistribution, ProfitSharePlan, ProfitSharingPeriod } from '~/types/profit-sharing'
import type {
  ProfitAllocationLockInput,
  ProfitDistributionCreateInput,
  ProfitDistributionVoidInput,
  ProfitShareQuery,
  ProfitSharePlanSaveInput,
} from '~/utils/validators/profit-sharing'
import { BuildingRepository } from '../../repositories/buildings'
import { ProfitSharingRepository } from '../../repositories/profit-sharing'
import { assertBuildingScope } from '../../utils/scope'
import { OperationsReportService } from '../operations-report/report'
import { buildProfitSharingPeriod } from './period'

async function requireBuilding(event: H3Event, user: AuthUser, buildingId: string, mode: 'read' | 'write') {
  await assertBuildingScope(event, user, buildingId, mode)
  const building = await BuildingRepository.findById(event, buildingId)
  if (!building) throwNotFound('Không tìm thấy tòa nhà')
  return building
}

// QA buildings are reported under the QA data scope (admin-only, D-12); everything else under `real`.
function reportFor(event: H3Event, user: AuthUser, building: Building, query: ProfitShareQuery) {
  return OperationsReportService.getReport(event, user, { ...query, data_scope: building.isQa ? 'qa' : 'real' })
}

export const ProfitSharingService = {
  async getPeriod(event: H3Event, user: AuthUser, query: ProfitShareQuery): Promise<ProfitSharingPeriod> {
    requireCapability(user, 'profit-sharing.read', 'Không có quyền xem chia lợi nhuận')
    const building = await requireBuilding(event, user, query.building_id, 'read')
    const [report, plan, allocations, distributions, shareholders, latestAllocatedPeriod] = await Promise.all([
      reportFor(event, user, building, query),
      ProfitSharingRepository.findEffectivePlan(event, building.id, query.period_year, query.period_month),
      ProfitSharingRepository.listAllocations(event, building.id, query.period_year, query.period_month),
      ProfitSharingRepository.listDistributions(event, building.id, query.period_year, query.period_month),
      ProfitSharingRepository.listShareholders(event, building.id),
      ProfitSharingRepository.findLatestAllocatedPeriod(event, building.id),
    ])
    return buildProfitSharingPeriod({ query, report, plan, allocations, distributions, shareholders, latestAllocatedPeriod })
  },

  async savePlan(event: H3Event, user: AuthUser, input: ProfitSharePlanSaveInput): Promise<ProfitSharePlan> {
    requireCapability(user, 'profit-sharing.manage', 'Không có quyền đổi tỷ lệ chia lợi nhuận')
    await requireBuilding(event, user, input.building_id, 'write')
    return ProfitSharingRepository.savePlan(event, user.id, input)
  },

  async lockAllocation(event: H3Event, user: AuthUser, input: ProfitAllocationLockInput): Promise<ProfitAllocation> {
    requireCapability(user, 'profit-sharing.lock', 'Chỉ quản trị viên được chốt số chia lợi nhuận')
    const building = await requireBuilding(event, user, input.building_id, 'write')
    const report = await reportFor(event, user, building, input)
    if (report.closure.status !== 'closed' || !report.closure.closedAt) {
      throwConflict('Báo cáo tháng chưa chốt. Chốt báo cáo trước khi chốt số chia.', { reason: 'PROFIT_SHARE_REPORT_OPEN' })
    }
    const metrics = report.metrics
    return ProfitSharingRepository.lockAllocation(event, user.id, {
      building_id: input.building_id,
      period_year: input.period_year,
      period_month: input.period_month,
      operation_id: input.operation_id,
      supersede_reason: input.supersede_reason,
      // Prepaid allocations can leave sub-VND fractions; the stored basis is whole VND.
      profit_basis: Math.round(metrics.profitByRevenue),
      basis: {
        issuedRevenue: metrics.issuedRevenue,
        otherIncomeProfitTotal: metrics.otherIncomeProfitTotal,
        totalOperatingRevenue: metrics.totalOperatingRevenue,
        totalExpense: metrics.totalExpense,
        profitByRevenue: metrics.profitByRevenue,
        reserveRatePercent: report.reserveFund?.effectiveRatePercent ?? null,
        cashNet: report.finance?.cashFlow.net ?? null,
      },
      expected_closed_at: report.closure.closedAt,
    })
  },

  async recordDistribution(event: H3Event, user: AuthUser, input: ProfitDistributionCreateInput): Promise<ProfitDistribution> {
    requireCapability(user, 'profit-sharing.record', 'Không có quyền ghi nhận chi lợi nhuận')
    await requireBuilding(event, user, input.building_id, 'write')
    return ProfitSharingRepository.mutateDistribution(event, {
      p_action: 'create', p_distribution_id: null, p_payload: input, p_actor_id: user.id,
    })
  },

  async voidDistribution(event: H3Event, user: AuthUser, id: string, input: ProfitDistributionVoidInput): Promise<ProfitDistribution> {
    requireCapability(user, 'profit-sharing.record', 'Không có quyền hủy khoản chi lợi nhuận')
    const row = await ProfitSharingRepository.findDistribution(event, id)
    if (!row) throwNotFound('Không tìm thấy khoản chi')
    await assertBuildingScope(event, user, row.buildingId, 'write')
    return ProfitSharingRepository.mutateDistribution(event, {
      p_action: 'void', p_distribution_id: id, p_payload: input, p_actor_id: user.id,
    })
  },
}
