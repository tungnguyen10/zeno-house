import type { YearMonth } from '~/utils/profit-sharing/period'

export interface ProfitShareholder { id: string, displayName: string, archived: boolean }
export interface ProfitSharePlanLine { shareholderId: string, displayName: string, ratioBp: number, isRemainderRecipient: boolean, position: number }
export interface ProfitSharePlan { id: string, effectiveYear: number, effectiveMonth: number, note: string | null, createdAt: string, lines: ProfitSharePlanLine[] }
export interface ProfitAllocationLine { shareholderId: string, displayName: string, ratioBp: number, amount: number, isRemainderRecipient: boolean }
export interface ProfitAllocation {
  id: string, planId: string, profitBasis: number, reserveAccrual: number, distributable: number,
  reportClosedAt: string, createdAt: string, supersededAt: string | null, supersedeReason: string | null, lines: ProfitAllocationLine[]
}
export interface ProfitDistribution {
  id: string, shareholderId: string, displayName: string, amount: number, paidDate: string,
  method: string | null, reference: string | null, note: string | null, createdAt: string, voidedAt: string | null, voidReason: string | null
}
export interface ProfitShareholderBalance { shareholderId: string, displayName: string, allocated: number, distributed: number, remaining: number }
export interface ProfitSharingPreview {
  profitBasis: number, reserveAccrual: number, reserveAccrualIsEstimated: boolean, distributable: number,
  cashNet: number | null, lines: ProfitAllocationLine[]
}
export interface ProfitSharingPeriod {
  latestAllocatedPeriod: YearMonth | null
  buildingId: string, periodYear: number, periodMonth: number
  report: { status: 'open' | 'closed', closedAt: string | null, reopenedAfterAllocation: boolean }
  plan: ProfitSharePlan | null
  preview: ProfitSharingPreview | null
  allocation: ProfitAllocation | null
  history: ProfitAllocation[]
  distributions: ProfitDistribution[]
  balances: ProfitShareholderBalance[]
  shareholders: ProfitShareholder[]
}
