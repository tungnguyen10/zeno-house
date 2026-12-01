/**
 * In-place updates are opt-in by inspected route. Shared shell editors and
 * transport mutations are guarded separately. New routes fail closed.
 *
 * Deferred dashboard families: billing, buildings, contracts, invoices, rooms,
 * tenants, shared-expenses, operations-report, showcases, and all settings
 * except the exact routes below (including access requests / tenant accounts).
 * Their existing forms keep working; users save/close and visit the overview
 * before applying an update. Do not infer safety from the absence of a form.
 */
const guardedPaths = new Set([
  '/dashboard',
  '/dashboard/settings',
  '/dashboard/settings/profile',
  '/dashboard/settings/security',
  '/dashboard/settings/managers',
  '/dashboard/tenant-support-requests',
  '/portal',
  '/portal/room',
  '/portal/invoices',
  '/portal/profile',
  '/portal/profile/edit',
  '/portal/profile/password',
  '/portal/requests',
])

export function isPwaRouteGuarded(path: string): boolean {
  const normalized = path.replace(/\/+$/, '') || '/'
  return guardedPaths.has(normalized) || /^\/portal\/invoices\/[^/]+$/.test(normalized)
}
