import type { OperationsReport } from '~/types/operations-report'
import { bumpReportingDataVersion } from '../../utils/reporting-data-version'
import { TtlCache } from '../../utils/ttl-cache'

const OPEN_REPORT_TTL_MS = 15_000
/** Invoice payments can still change a closed report's collection figures (R12). */
export const CLOSED_REPORT_TTL_MS = 300_000

const reportCache = new TtlCache<OperationsReport>(500)
const closedVersionByBaseKey = new Map<string, string>()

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
  return reportCache.get(closedVersionByBaseKey.get(key) ?? key)
}

export function cacheOperationsReport(key: string, report: OperationsReport): void {
  if (report.closure.status === 'closed') {
    const version = report.closure.updatedAt ?? report.closure.closedAt ?? 'closed'
    const versionedKey = `${key}:version:${version}`
    closedVersionByBaseKey.set(key, versionedKey)
    reportCache.set(versionedKey, report, CLOSED_REPORT_TTL_MS)
    return
  }
  closedVersionByBaseKey.delete(key)
  reportCache.set(key, report, OPEN_REPORT_TTL_MS)
}

export function invalidateOperationsReport(buildingId: string): void {
  reportCache.deleteMatching(key => key.startsWith(`${buildingId}:`))
  for (const key of closedVersionByBaseKey.keys()) {
    if (key.startsWith(`${buildingId}:`)) closedVersionByBaseKey.delete(key)
  }
  bumpReportingDataVersion()
}

export function clearOperationsReportCache(): void {
  reportCache.clear()
  closedVersionByBaseKey.clear()
}
