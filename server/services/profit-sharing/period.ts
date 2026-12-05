import type { OperationsReport } from '~/types/operations-report'
import type {
  ProfitAllocation,
  ProfitDistribution,
  ProfitSharePlan,
  ProfitShareholder,
  ProfitShareholderBalance,
  ProfitSharingPeriod,
} from '~/types/profit-sharing'
import type { ProfitShareQuery } from '~/utils/validators/profit-sharing'
import type { YearMonth } from '~/utils/profit-sharing/period'
import { splitDistributable } from '~/utils/profit-sharing/split'

interface PeriodInput {
  query: ProfitShareQuery
  report: OperationsReport
  plan: ProfitSharePlan | null
  allocations: ProfitAllocation[]
  distributions: ProfitDistribution[]
  shareholders: ProfitShareholder[]
  latestAllocatedPeriod: YearMonth | null
}

function buildBalances(allocation: ProfitAllocation | null, distributions: ProfitDistribution[]): ProfitShareholderBalance[] {
  if (!allocation) return []
  const paid = new Map<string, number>()
  for (const item of distributions) {
    if (!item.voidedAt) paid.set(item.shareholderId, (paid.get(item.shareholderId) ?? 0) + item.amount)
  }
  return allocation.lines.map((line) => {
    const distributed = paid.get(line.shareholderId) ?? 0
    return {
      shareholderId: line.shareholderId,
      displayName: line.displayName,
      allocated: line.amount,
      distributed,
      remaining: line.amount - distributed,
    }
  })
}

export function buildProfitSharingPeriod(input: PeriodInput): ProfitSharingPeriod {
  const { query, report, plan, allocations, distributions, shareholders, latestAllocatedPeriod } = input
  const closed = report.closure.status === 'closed'
  const reserveAccrual = closed
    ? report.reserveFund?.monthlyAccrual ?? 0
    : report.reserveFund?.monthlyAccrualEstimated ?? 0
  const profitBasis = Math.round(report.metrics.profitByRevenue)
  const distributable = Math.max(profitBasis - reserveAccrual, 0)
  const preview = plan
    ? {
        profitBasis,
        reserveAccrual,
        reserveAccrualIsEstimated: !closed,
        distributable,
        cashNet: report.finance?.cashFlow.net ?? null,
        lines: splitDistributable(distributable, plan.lines).map(line => ({
          shareholderId: line.shareholderId,
          displayName: plan.lines.find(item => item.shareholderId === line.shareholderId)?.displayName ?? '',
          ratioBp: line.ratioBp,
          amount: line.amount,
          isRemainderRecipient: line.isRemainderRecipient,
        })),
      }
    : null
  const allocation = allocations.find(item => !item.supersededAt) ?? null
  // Compare instants: the report and Postgres serialize the close time differently.
  // A refreshed reserve accrual changes the figures without changing the close time.
  const reopenedAfterAllocation = Boolean(allocation)
    && (!closed
      || Date.parse(report.closure.closedAt!) !== Date.parse(allocation!.reportClosedAt)
      || reserveAccrual !== allocation!.reserveAccrual)

  return {
    buildingId: query.building_id,
    periodYear: query.period_year,
    periodMonth: query.period_month,
    report: { status: report.closure.status, closedAt: report.closure.closedAt, reopenedAfterAllocation },
    plan,
    preview,
    allocation,
    history: allocations.filter(item => item.supersededAt),
    distributions,
    balances: buildBalances(allocation, distributions),
    shareholders,
    latestAllocatedPeriod,
  }
}
