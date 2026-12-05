export interface YearMonth { year: number, month: number }

const index = (value: YearMonth) => value.year * 12 + (value.month - 1)

/**
 * First month a new ratio can start: `save_profit_share_plan` rejects a month that has, or is followed by,
 * an active allocation (PROFIT_SHARE_PERIOD_ALLOCATED). So start at the viewed month, or the month after the
 * latest allocation when that is later.
 */
export function defaultPlanStart(viewed: YearMonth, latestAllocated: YearMonth | null): YearMonth {
  if (!latestAllocated) return viewed
  const next = latestAllocated.month === 12
    ? { year: latestAllocated.year + 1, month: 1 }
    : { year: latestAllocated.year, month: latestAllocated.month + 1 }
  return index(next) > index(viewed) ? next : viewed
}
