export type TenantPushSubscriptionStatus = 'active' | 'disabled' | 'expired'

/** Why a device stopped receiving push; the dispatcher may add provider-driven reasons. */
export type TenantPushDisabledReason =
  | 'unsubscribed'
  | 'device_limit'
  | 'account_revoked'
  | 'account_disabled'

/** Caller-facing device state; never exposes endpoints or keys. */
export interface TenantPushDeviceSummary {
  devices: number
}
