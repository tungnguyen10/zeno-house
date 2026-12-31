import { classifyApiNamespace } from '../utils/api-namespace'
import { roleOf } from '../utils/roles'
import { ROLES } from '../../app/utils/constants/roles'
import { requiresTenantOnboarding } from '../../app/utils/tenant-onboarding'
import { UserRepository } from '../repositories/users'
import { measureApiSegment } from '../utils/performance'
import { forgetValidatedAccount, isRecentlyValidated, rememberValidatedAccount } from '../utils/validated-accounts'

const INTERNAL_ROLES = new Set<string>([ROLES.ADMIN, ROLES.OWNER, ROLES.MANAGER])

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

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
  // Only reads may rely on a recent check: a deleted or suspended user must not write, whichever instance answers.
  const isRead = !event.method || READ_METHODS.has(event.method)
  if (isRead && isRecentlyValidated(user.id, role)) return
  return measureApiSegment(event, 'namespace', async () => {
    // JWT claims can outlive deletion, suspension or a role change. The existing
    // per-request Auth account cache keeps this check shared with domain services.
    const account = await UserRepository.getAuthAccount(event, user.id)
    const banExpiry = account?.bannedUntil ? Date.parse(account.bannedUntil) : null
    if (!account || account.deletedAt || account.role !== role
      || (banExpiry !== null && (!Number.isFinite(banExpiry) || banExpiry > Date.now()))) {
      forgetValidatedAccount(user.id)
      throwNotFound('Không tìm thấy')
    }
    if (apiNamespace === 'tenant' && account.tenantOnboardingStage === 'password_required') {
      throwForbidden('Cần hoàn tất thiết lập tài khoản trước khi sử dụng portal')
    }
    rememberValidatedAccount(user.id, role)
  })
})
