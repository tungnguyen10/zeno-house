/**
 * Per-instance data version for reporting caches (P08-1). Bumped after every successful
 * API mutation, so the next read on this instance recomputes. Other instances rely on
 * their short TTLs. Callers must read the version BEFORE loading data.
 */
let version = 0

export function getReportingDataVersion(): number {
  return version
}

export function bumpReportingDataVersion(): number {
  version += 1
  return version
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function isDataMutationResponse(method: string, path: string, status: number): boolean {
  return path.startsWith('/api/') && !SAFE_METHODS.has(method.toUpperCase()) && status < 400
}
