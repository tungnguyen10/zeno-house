import type { OperationsReport } from '~/types/operations-report'
import { bumpReportingDataVersion } from '../../utils/reporting-data-version'
import { TtlCache } from '../../utils/ttl-cache'

const OPEN_REPORT_TTL_MS = 15_000
/** Invoice payments can still change a closed report's collection figures (R12). */
export const CLOSED_REPORT_TTL_MS = 300_000

const reportCache = new TtlCache<OperationsReport>(500)

export function operationsReportCacheKey(
  buildingId: string,
  periodYear: number,
  periodMonth: number,
  includeReserveFund: boolean,
  version: number,
): string {
  return `${buildingId}:${periodYear}:${periodMonth}:reserve-${includeReserveFund ? 'yes' : 'no'}:data-v${version}`
}

export function getCachedOperationsReport(key: string): OperationsReport | undefined {
  return reportCache.get(key)
}

export function cacheOperationsReport(key: string, report: OperationsReport): void {
  const ttl = report.closure.status === 'closed' ? CLOSED_REPORT_TTL_MS : OPEN_REPORT_TTL_MS
  reportCache.set(key, report, ttl)
}

export function invalidateOperationsReport(buildingId: string): void {
  reportCache.deleteMatching(key => key.startsWith(`${buildingId}:`))
  bumpReportingDataVersion()
}

export function clearOperationsReportCache(): void {
  reportCache.clear()
}
