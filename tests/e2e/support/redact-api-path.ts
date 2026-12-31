// Segments that are fixed route words. Anything else after /api (ids, UUIDs, slugs, numbers)
// is replaced, so a record id never reaches a perf report.
const STATIC_SEGMENTS = new Set([
  'buildings', 'building', 'dashboard', 'contracts', 'rooms', 'tenants', 'invoices', 'billing',
  'debts', 'debt', 'overdue', 'overview', 'summary', 'snapshot', 'stats', 'operations-report',
  'me', 'session', 'notifications', 'meter-readings', 'payments', 'maintenance', 'intelligence',
])

export function redactApiPath(pathname: string): string {
  const segments = pathname.split('?')[0]!.split('/').filter(Boolean)
  if (segments[0] !== 'api') return '/:unknown'
  const rest = segments.slice(1, 4).map(s => (STATIC_SEGMENTS.has(s) ? s : ':id'))
  return `/api${rest.length ? `/${rest.join('/')}` : ''}`
}
