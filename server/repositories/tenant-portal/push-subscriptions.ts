import type { H3Event } from 'h3'
import type { TenantPushDisabledReason } from '~/types/tenant-push-subscriptions'
import type { TenantPushSubscriptionKeyFields, TenantPushSubscriptionRow } from '~/utils/mappers/tenant-push-subscriptions'
import { db } from '../../utils/db'

// Not yet in generated database types (migration 20261202090000); casts stay local to this file.
const SUBSCRIPTIONS = 'tenant_push_subscriptions' as never
const SUBSCRIPTION_SELECT = 'id, auth_user_id, tenant_id, endpoint, p256dh, auth_secret, user_agent, binding_version, eligible_from, status, disabled_reason, updated_at'

type DbError = { code?: string } | null

/**
 * Endpoints and keys are secrets: PostgreSQL messages/details can echo them
 * (for example unique-key details), so only the SQLSTATE code is logged.
 */
function throwRedacted(error: DbError, context: string): never {
  throwDbError({ code: error?.code, message: 'tenant push subscription query failed' }, context)
}

export interface TenantPushOwner {
  authUserId: string
  tenantId: string
}

export interface TenantPushActiveDevice {
  id: string
  updated_at: string
}

export const TenantPushSubscriptionRepository = {
  async findByEndpoint(event: H3Event, endpoint: string): Promise<TenantPushSubscriptionRow | null> {
    const { data, error } = await db(event)
      .from(SUBSCRIPTIONS)
      .select(SUBSCRIPTION_SELECT)
      .eq('endpoint' as never, endpoint as never)
      .maybeSingle()
    if (error) throwRedacted(error, 'tenantPortal.pushSubscriptions.findByEndpoint')
    return (data ?? null) as unknown as TenantPushSubscriptionRow | null
  },

  /** Returns null when the endpoint was inserted concurrently (unique violation). */
  async insert(
    event: H3Event,
    owner: TenantPushOwner,
    endpoint: string,
    fields: TenantPushSubscriptionKeyFields,
  ): Promise<TenantPushSubscriptionRow | null> {
    const { data, error } = await db(event)
      .from(SUBSCRIPTIONS)
      .insert({ auth_user_id: owner.authUserId, tenant_id: owner.tenantId, endpoint, ...fields } as never)
      .select(SUBSCRIPTION_SELECT)
      .single()
    if (error?.code === '23505') return null
    if (error) throwRedacted(error, 'tenantPortal.pushSubscriptions.insert')
    return data as unknown as TenantPushSubscriptionRow
  },

  /** Same owner, still active: refresh keys only. Null when the binding changed concurrently. */
  async refreshKeys(
    event: H3Event,
    current: TenantPushSubscriptionRow,
    fields: TenantPushSubscriptionKeyFields,
  ): Promise<TenantPushSubscriptionRow | null> {
    const { data, error } = await db(event)
      .from(SUBSCRIPTIONS)
      .update(fields as never)
      .eq('id' as never, current.id as never)
      .eq('binding_version' as never, current.binding_version as never)
      .eq('auth_user_id' as never, current.auth_user_id as never)
      .eq('status' as never, 'active' as never)
      .select(SUBSCRIPTION_SELECT)
      .maybeSingle()
    if (error) throwRedacted(error, 'tenantPortal.pushSubscriptions.refreshKeys')
    return (data ?? null) as unknown as TenantPushSubscriptionRow | null
  },

  /**
   * New binding: owner, keys, active status and binding_version + 1. The database trigger
   * re-stamps eligible_from. Guarded by the read version; null when it changed concurrently.
   */
  async rebind(
    event: H3Event,
    current: TenantPushSubscriptionRow,
    owner: TenantPushOwner,
    fields: TenantPushSubscriptionKeyFields,
  ): Promise<TenantPushSubscriptionRow | null> {
    const { data, error } = await db(event)
      .from(SUBSCRIPTIONS)
      .update({
        ...fields,
        auth_user_id: owner.authUserId,
        tenant_id: owner.tenantId,
        binding_version: current.binding_version + 1,
        status: 'active',
        disabled_reason: null,
        last_success_at: null,
      } as never)
      .eq('id' as never, current.id as never)
      .eq('binding_version' as never, current.binding_version as never)
      .select(SUBSCRIPTION_SELECT)
      .maybeSingle()
    if (error) throwRedacted(error, 'tenantPortal.pushSubscriptions.rebind')
    return (data ?? null) as unknown as TenantPushSubscriptionRow | null
  },

  /** Active devices of a tenant, most recently refreshed first. */
  async listActiveForTenant(event: H3Event, tenantId: string): Promise<TenantPushActiveDevice[]> {
    const { data, error } = await db(event)
      .from(SUBSCRIPTIONS)
      .select('id, updated_at')
      .eq('tenant_id' as never, tenantId as never)
      .eq('status' as never, 'active' as never)
      .order('updated_at' as never, { ascending: false })
      .order('id' as never, { ascending: false })
    if (error) throwRedacted(error, 'tenantPortal.pushSubscriptions.listActiveForTenant')
    return (data ?? []) as unknown as TenantPushActiveDevice[]
  },

  async disableByIds(event: H3Event, ids: string[], reason: TenantPushDisabledReason): Promise<void> {
    if (!ids.length) return
    const { error } = await db(event)
      .from(SUBSCRIPTIONS)
      .update({ status: 'disabled', disabled_reason: reason } as never)
      .in('id' as never, ids as never)
      .eq('status' as never, 'active' as never)
    if (error) throwRedacted(error, 'tenantPortal.pushSubscriptions.disableByIds')
  },

  async disableOwned(
    event: H3Event,
    owner: TenantPushOwner,
    endpoint: string,
    reason: TenantPushDisabledReason,
  ): Promise<number> {
    const { data, error } = await db(event)
      .from(SUBSCRIPTIONS)
      .update({ status: 'disabled', disabled_reason: reason } as never)
      .eq('endpoint' as never, endpoint as never)
      .eq('auth_user_id' as never, owner.authUserId as never)
      .eq('tenant_id' as never, owner.tenantId as never)
      .eq('status' as never, 'active' as never)
      .select('id')
    if (error) throwRedacted(error, 'tenantPortal.pushSubscriptions.disableOwned')
    return (data ?? []).length
  },

  async disableAllForTenant(event: H3Event, tenantId: string, reason: TenantPushDisabledReason): Promise<number> {
    const { data, error } = await db(event)
      .from(SUBSCRIPTIONS)
      .update({ status: 'disabled', disabled_reason: reason } as never)
      .eq('tenant_id' as never, tenantId as never)
      .eq('status' as never, 'active' as never)
      .select('id')
    if (error) throwRedacted(error, 'tenantPortal.pushSubscriptions.disableAllForTenant')
    return (data ?? []).length
  },

  async countActive(event: H3Event, owner: TenantPushOwner): Promise<number> {
    const { count, error } = await db(event)
      .from(SUBSCRIPTIONS)
      .select('id', { count: 'exact', head: true })
      .eq('auth_user_id' as never, owner.authUserId as never)
      .eq('tenant_id' as never, owner.tenantId as never)
      .eq('status' as never, 'active' as never)
    if (error) throwRedacted(error, 'tenantPortal.pushSubscriptions.countActive')
    return count ?? 0
  },
}
