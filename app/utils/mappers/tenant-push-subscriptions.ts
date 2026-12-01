import type { TenantPushDeviceSummary, TenantPushDisabledReason, TenantPushSubscriptionStatus } from '~/types/tenant-push-subscriptions'
import type { TenantPushSubscriptionUpsertInput } from '~/utils/validators/tenant-push-subscriptions'

/** Subscription row; the table is not yet in generated database types. */
export interface TenantPushSubscriptionRow {
  id: string
  auth_user_id: string
  tenant_id: string
  endpoint: string
  p256dh: string
  auth_secret: string
  user_agent: string | null
  binding_version: number
  eligible_from: string
  status: TenantPushSubscriptionStatus
  disabled_reason: TenantPushDisabledReason | string | null
  updated_at: string
}

export interface TenantPushSubscriptionKeyFields {
  p256dh: string
  auth_secret: string
  user_agent: string | null
}

export function toTenantPushSubscriptionKeyFields(input: TenantPushSubscriptionUpsertInput): TenantPushSubscriptionKeyFields {
  return {
    p256dh: input.keys.p256dh,
    auth_secret: input.keys.auth,
    user_agent: input.userAgent ?? null,
  }
}

export function mapTenantPushDeviceSummary(activeDevices: number): TenantPushDeviceSummary {
  return { devices: activeDevices }
}
