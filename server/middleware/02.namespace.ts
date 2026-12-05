import { classifyApiNamespace } from '../utils/api-namespace'
import { roleOf } from '../utils/roles'
import { ROLES } from '../../app/utils/constants/roles'
import { requiresTenantOnboarding } from '../../app/utils/tenant-onboarding'
import { UserRepository } from '../repositories/users'
import { measureApiSegment } from '../utils/performance'

const INTERNAL_ROLES = new Set<string>([ROLES.ADMIN, ROLES.OWNER, ROLES.MANAGER])

// Bounds Auth admin API traffic; a revoked account stays usable for at most this long
// on a warm instance. Only accounts that passed every check are stored.
const ACCOUNT_CHECK_TTL_MS = 15_000
const ACCOUNT_CHECK_MAX_ENTRIES = 500
const validatedAccounts = new Map<string, number>()

function isRecentlyValidated(userId: string | undefined, role: string | null): boolean {
  if (!userId) return false
  const expiresAt = validatedAccounts.get(`${userId}:${role}`)
  if (expiresAt === undefined) return false
  if (expiresAt > Date.now()) return true
  validatedAccounts.delete(`${userId}:${role}`)
  return false
}

function rememberValidated(userId: string | undefined, role: string | null) {
  if (!userId) return
  if (validatedAccounts.size >= ACCOUNT_CHECK_MAX_ENTRIES) {
    const now = Date.now()
    for (const [key, expiresAt] of validatedAccounts) if (expiresAt <= now) validatedAccounts.delete(key)
    if (validatedAccounts.size >= ACCOUNT_CHECK_MAX_ENTRIES) validatedAccounts.clear()
  }
  validatedAccounts.set(`${userId}:${role}`, Date.now() + ACCOUNT_CHECK_TTL_MS)
}

export default defineEventHandler((event) => {
  const apiNamespace = classifyApiNamespace(event.path)
  if (!apiNamespace) return

  event.context.apiNamespace = apiNamespace

  const user = event.context.user
  if (!user) return

  if (apiNamespace === 'auth') return

  const role = roleOf(user)
  if (apiNamespace === 'tenant' && requiresTenantOnboarding(user)) {
    throwForbidden('Cần hoàn tất thiết lập tài khoản trước khi sử dụng portal')
  }
  const allowed = apiNamespace === 'tenant'
    ? role === ROLES.TENANT
    : role !== null && INTERNAL_ROLES.has(role)

  if (!allowed) throwNotFound('Không tìm thấy')
  if (isRecentlyValidated(user.id, role)) return
  return measureApiSegment(event, 'namespace', async () => {
    // JWT claims can outlive deletion, suspension or a role change. The existing
    // per-request Auth account cache keeps this check shared with domain services.
    const account = await UserRepository.getAuthAccount(event, user.id)
    const banExpiry = account?.bannedUntil ? Date.parse(account.bannedUntil) : null
    if (!account || account.deletedAt || account.role !== role
      || (banExpiry !== null && (!Number.isFinite(banExpiry) || banExpiry > Date.now()))) {
      throwNotFound('Không tìm thấy')
    }
    if (apiNamespace === 'tenant' && account.tenantOnboardingStage === 'password_required') {
      throwForbidden('Cần hoàn tất thiết lập tài khoản trước khi sử dụng portal')
    }
    rememberValidated(user.id, role)
  })
})
