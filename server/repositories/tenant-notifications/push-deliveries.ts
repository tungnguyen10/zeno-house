import type { H3Event } from 'h3'
import { db } from '../../utils/db'

// Not yet in generated database types (migrations 20261202090000/20261203090000); casts stay local.
const DELIVERIES = 'tenant_push_deliveries' as never
const SUBSCRIPTIONS = 'tenant_push_subscriptions' as never

export interface TenantPushClaimedDelivery {
  id: string
  recipient_id: string
  subscription_id: string
  binding_version: number
  attempt_count: number
  created_at: string
  notification_id: string
  notification_created_at: string
  tenant_id: string
  endpoint: string
  p256dh: string
  auth_secret: string
}

export interface TenantPushFanoutSummary {
  done: number
  skipped: number
  deliveries: number
}

export interface TenantPushSendCheck {
  delivery_id: string
  skip_reason: string | null
}

type DbError = { code?: string } | null
type RpcResponse<T> = PromiseLike<{ data: T | null; error: DbError }>
type DispatchRpc = {
  (name: 'fan_out_tenant_push_notifications', args: { p_limit: number }): RpcResponse<TenantPushFanoutSummary>
  (name: 'claim_tenant_push_deliveries', args: { p_worker: string; p_limit: number; p_lease_seconds: number }): RpcResponse<TenantPushClaimedDelivery[]>
  (name: 'tenant_push_delivery_send_checks', args: { p_delivery_ids: string[] }): RpcResponse<TenantPushSendCheck[]>
}

/** Endpoints and keys are secrets that PostgreSQL details can echo: only the SQLSTATE is logged. */
function throwRedacted(error: DbError, context: string): never {
  throwDbError({ code: error?.code, message: 'tenant push delivery query failed' }, context)
}

function rpc(event: H3Event): DispatchRpc {
  const client = db(event)
  return client.rpc.bind(client) as unknown as DispatchRpc
}

interface LeaseGuard {
  id: string
  workerId: string
}

/** Returns false when the lease was lost (expired and reclaimed): nothing was written. */
async function finish(
  event: H3Event,
  guard: LeaseGuard,
  fields: Record<string, unknown>,
  context: string,
): Promise<boolean> {
  const { data, error } = await db(event)
    .from(DELIVERIES)
    .update({ ...fields, lease_expires_at: null, locked_by: null } as never)
    .eq('id' as never, guard.id as never)
    .eq('status' as never, 'processing' as never)
    .eq('locked_by' as never, guard.workerId as never)
    .select('id')
  if (error) throwRedacted(error, context)
  return Array.isArray(data) && data.length > 0
}

export const TenantPushDeliveryRepository = {
  async fanOut(event: H3Event, limit: number): Promise<TenantPushFanoutSummary> {
    const { data, error } = await rpc(event)('fan_out_tenant_push_notifications', { p_limit: limit })
    if (error) throwRedacted(error, 'tenantNotifications.push.fanOut')
    return {
      done: Number(data?.done ?? 0),
      skipped: Number(data?.skipped ?? 0),
      deliveries: Number(data?.deliveries ?? 0),
    }
  },

  async claim(event: H3Event, workerId: string, limit: number, leaseSeconds: number): Promise<TenantPushClaimedDelivery[]> {
    const { data, error } = await rpc(event)('claim_tenant_push_deliveries', {
      p_worker: workerId,
      p_limit: limit,
      p_lease_seconds: leaseSeconds,
    })
    if (error) throwRedacted(error, 'tenantNotifications.push.claim')
    return data ?? []
  },

  async sendChecks(event: H3Event, deliveryIds: string[]): Promise<TenantPushSendCheck[]> {
    if (deliveryIds.length === 0) return []
    const { data, error } = await rpc(event)('tenant_push_delivery_send_checks', { p_delivery_ids: deliveryIds })
    if (error) throwRedacted(error, 'tenantNotifications.push.sendChecks')
    return data ?? []
  },

  async markAccepted(
    event: H3Event,
    input: LeaseGuard & { subscriptionId: string; bindingVersion: number; acceptedAt: string },
  ): Promise<boolean> {
    const updated = await finish(event, input, { status: 'accepted', accepted_at: input.acceptedAt, last_error_code: null }, 'tenantNotifications.push.markAccepted')
    if (!updated) return false
    const { error } = await db(event)
      .from(SUBSCRIPTIONS)
      .update({ last_success_at: input.acceptedAt } as never)
      .eq('id' as never, input.subscriptionId as never)
      .eq('binding_version' as never, input.bindingVersion as never)
    if (error) throwRedacted(error, 'tenantNotifications.push.markSubscriptionSuccess')
    return true
  },

  async markRetry(event: H3Event, input: LeaseGuard & { nextAttemptAt: string; errorCode: string }): Promise<boolean> {
    return finish(event, input, {
      status: 'queued',
      next_attempt_at: input.nextAttemptAt,
      last_error_code: input.errorCode,
    }, 'tenantNotifications.push.markRetry')
  },

  async markFailed(event: H3Event, input: LeaseGuard & { errorCode: string }): Promise<boolean> {
    return finish(event, input, { status: 'failed', last_error_code: input.errorCode }, 'tenantNotifications.push.markFailed')
  },

  async markSkipped(event: H3Event, input: LeaseGuard & { reason: string }): Promise<boolean> {
    return finish(event, input, { status: 'skipped', last_error_code: input.reason }, 'tenantNotifications.push.markSkipped')
  },

  /**
   * Provider says the endpoint is gone: stop this job and retire the binding it was sent for. The
   * binding is retired even if the lease was lost, because the provider answer stays true.
   */
  async markExpired(
    event: H3Event,
    input: LeaseGuard & { subscriptionId: string; bindingVersion: number; errorCode: string },
  ): Promise<boolean> {
    const updated = await finish(event, input, { status: 'expired', last_error_code: input.errorCode }, 'tenantNotifications.push.markExpired')
    const { error } = await db(event)
      .from(SUBSCRIPTIONS)
      .update({ status: 'expired', disabled_reason: 'provider_gone' } as never)
      .eq('id' as never, input.subscriptionId as never)
      .eq('binding_version' as never, input.bindingVersion as never)
      .eq('status' as never, 'active' as never)
    if (error) throwRedacted(error, 'tenantNotifications.push.expireSubscription')
    return updated
  },

  /** Hands back a claimed job that was never attempted (time budget exhausted). */
  async release(event: H3Event, input: LeaseGuard & { attemptCount: number }): Promise<boolean> {
    return finish(event, input, {
      status: 'queued',
      next_attempt_at: new Date().toISOString(),
      attempt_count: Math.max(0, input.attemptCount),
    }, 'tenantNotifications.push.release')
  },
}
