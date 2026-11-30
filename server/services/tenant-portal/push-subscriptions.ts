import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { TenantPushDeviceSummary, TenantPushDisabledReason } from '~/types/tenant-push-subscriptions'
import type {
  TenantPushSubscriptionDeleteInput,
  TenantPushSubscriptionUpsertInput,
} from '~/utils/validators/tenant-push-subscriptions'
import type { TenantPushSubscriptionRow } from '~/utils/mappers/tenant-push-subscriptions'
import { mapTenantPushDeviceSummary, toTenantPushSubscriptionKeyFields } from '~/utils/mappers/tenant-push-subscriptions'
import { TenantPushSubscriptionRepository, type TenantPushOwner } from '../../repositories/tenant-portal/push-subscriptions'
import { resolveTenantId } from '../../utils/scope'
import { can } from '../../utils/permissions'
import { throwConflict, throwForbidden } from '../../utils/errors'

export const TENANT_PUSH_MAX_ACTIVE_DEVICES = 10
const MAX_BIND_ATTEMPTS = 3

/** Owner is always the authenticated account and its server-resolved tenant, never client input. */
async function resolveOwner(event: H3Event, user: AuthUser): Promise<TenantPushOwner> {
  if (!can(user, 'tenant.notifications.read')) throwForbidden('Không có quyền bật thông báo')
  return { authUserId: user.id, tenantId: await resolveTenantId(event, user) }
}

function isSameActiveOwner(row: TenantPushSubscriptionRow, owner: TenantPushOwner): boolean {
  return row.status === 'active' && row.auth_user_id === owner.authUserId && row.tenant_id === owner.tenantId
}

async function bind(
  event: H3Event,
  owner: TenantPushOwner,
  input: TenantPushSubscriptionUpsertInput,
): Promise<TenantPushSubscriptionRow> {
  const fields = toTenantPushSubscriptionKeyFields(input)
  // Optimistic retries cover concurrent subscribe/rebind of the same installation.
  for (let attempt = 0; attempt < MAX_BIND_ATTEMPTS; attempt += 1) {
    const existing = await TenantPushSubscriptionRepository.findByEndpoint(event, input.endpoint)
    const bound = !existing
      ? await TenantPushSubscriptionRepository.insert(event, owner, input.endpoint, fields)
      : isSameActiveOwner(existing, owner)
        ? await TenantPushSubscriptionRepository.refreshKeys(event, existing, fields)
        : await TenantPushSubscriptionRepository.rebind(event, existing, owner, fields)
    if (bound) return bound
  }
  throwConflict('Thiết bị đang được cập nhật, vui lòng thử lại')
}

async function enforceDeviceCap(event: H3Event, tenantId: string, keepId: string): Promise<void> {
  const active = await TenantPushSubscriptionRepository.listActiveForTenant(event, tenantId)
  if (active.length <= TENANT_PUSH_MAX_ACTIVE_DEVICES) return
  const kept = [keepId, ...active.map(device => device.id).filter(id => id !== keepId)]
  await TenantPushSubscriptionRepository.disableByIds(event, kept.slice(TENANT_PUSH_MAX_ACTIVE_DEVICES), 'device_limit')
}

async function summarize(event: H3Event, owner: TenantPushOwner): Promise<TenantPushDeviceSummary> {
  return mapTenantPushDeviceSummary(await TenantPushSubscriptionRepository.countActive(event, owner))
}

export const TenantPushSubscriptionService = {
  /**
   * Enable push on the caller's current device. A new installation, an endpoint owned by another
   * account, or a disabled/expired device gets a new binding (binding_version + 1, fresh
   * database-stamped eligible_from). The same active owner only refreshes keys.
   */
  async upsert(event: H3Event, user: AuthUser, input: TenantPushSubscriptionUpsertInput): Promise<TenantPushDeviceSummary> {
    const owner = await resolveOwner(event, user)
    const bound = await bind(event, owner, input)
    await enforceDeviceCap(event, owner.tenantId, bound.id)
    return summarize(event, owner)
  },

  /** Disable the caller's device (opt-out or before logout). Another account's endpoint is a silent no-op. */
  async remove(event: H3Event, user: AuthUser, input: TenantPushSubscriptionDeleteInput): Promise<TenantPushDeviceSummary> {
    const owner = await resolveOwner(event, user)
    await TenantPushSubscriptionRepository.disableOwned(event, owner, input.endpoint, 'unsubscribed')
    return summarize(event, owner)
  },

  async summary(event: H3Event, user: AuthUser): Promise<TenantPushDeviceSummary> {
    return summarize(event, await resolveOwner(event, user))
  },

  /** Account lifecycle hook: stop every device of the tenant immediately, without waiting for the dispatcher. */
  async disableForTenant(event: H3Event, tenantId: string, reason: TenantPushDisabledReason): Promise<number> {
    return TenantPushSubscriptionRepository.disableAllForTenant(event, tenantId, reason)
  },
}
