import { randomUUID } from 'node:crypto'
import type { H3Event } from 'h3'
import { isAllowedPushEndpoint } from '~/utils/validators/tenant-push-subscriptions'
import { TenantPushDeliveryRepository } from '../../repositories/tenant-notifications/push-deliveries'
import type { TenantPushClaimedDelivery, TenantPushFanoutSummary } from '../../repositories/tenant-notifications/push-deliveries'
import { classifyPushResult, isPushEventTooOld, planRetry, pushPayload, pushTopic } from './push-policy'
import { TenantWebPushAdapter } from './web-push'
import type { VapidConfig } from './web-push'
import { QaOutboundService } from '../qa-outbound'

export const TENANT_PUSH_DEFAULT_BATCH_SIZE = 50
const MAX_BATCH_SIZE = 500
const FANOUT_LIMIT = 200
const CONCURRENCY = 4
/** No new send starts after this; in-flight sends are bounded by the adapter request timeout. */
const TIME_BUDGET_MS = 20_000
/** Longer than the time budget plus one request timeout, so a live worker never loses its lease. */
const LEASE_SECONDS = 120

type DeliveryOutcome = 'accepted' | 'retried' | 'failed' | 'expired' | 'skipped' | 'released' | 'leaseLost' | 'error'

export interface TenantPushDispatchResult {
  skipped: boolean
  reason: string | null
  fanout: TenantPushFanoutSummary
  claimed: number
  accepted: number
  retried: number
  failed: number
  expired: number
  skippedDeliveries: number
  released: number
  /** Outcome not recorded: the lease expired and another run owns (or finished) the job. */
  leaseLost: number
  errors: number
}

function enabled(value: unknown): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') return value.trim().toLowerCase() === 'true'
  return false
}

function batchSize(value: unknown): number {
  const size = Math.floor(Number(value))
  if (!Number.isFinite(size) || size < 1) return TENANT_PUSH_DEFAULT_BATCH_SIZE
  return Math.min(size, MAX_BATCH_SIZE)
}

function emptyResult(reason: string | null): TenantPushDispatchResult {
  return {
    skipped: reason !== null,
    reason,
    fanout: { done: 0, skipped: 0, deliveries: 0 },
    claimed: 0,
    accepted: 0,
    retried: 0,
    failed: 0,
    expired: 0,
    skippedDeliveries: 0,
    released: 0,
    leaseLost: 0,
    errors: 0,
  }
}

/** The endpoint is sent in the WHATWG-normalized form N4 validated; anything off the allowlist is never called. */
function normalizedEndpoint(endpoint: string): string | null {
  try {
    const href = new URL(endpoint).href
    return isAllowedPushEndpoint(href) ? href : null
  }
  catch {
    return null
  }
}

// Logs carry only fixed codes: never endpoints, keys, VAPID material or raw provider errors.
function logOperational(code: string, details: Record<string, string | number> = {}): void {
  console.error('[tenant-push-dispatch]', code, details)
}

interface DispatchContext {
  event: H3Event
  workerId: string
  vapid: VapidConfig
  deadline: number
}

/** Every write is lease-guarded; a write that hit no row means the lease was lost. */
function recorded(outcome: DeliveryOutcome, written: boolean): DeliveryOutcome {
  return written ? outcome : 'leaseLost'
}

async function dispatchOne(context: DispatchContext, row: TenantPushClaimedDelivery): Promise<DeliveryOutcome> {
  const { event, workerId } = context
  const guard = { id: row.id, workerId }

  // Design 6: never deliver alerts in bulk for old events, however late the fan-out happened.
  if (isPushEventTooOld(row.notification_created_at, Date.now())) {
    return recorded('skipped', await TenantPushDeliveryRepository.markSkipped(event, { ...guard, reason: 'event_too_old' }))
  }

  const [check] = await TenantPushDeliveryRepository.sendChecks(event, [row.id])
  if (!check || check.delivery_id !== row.id) {
    return recorded('skipped', await TenantPushDeliveryRepository.markSkipped(event, { ...guard, reason: 'delivery_missing' }))
  }
  if (check.skip_reason) {
    return recorded('skipped', await TenantPushDeliveryRepository.markSkipped(event, { ...guard, reason: check.skip_reason }))
  }

  if (!await QaOutboundService.pushAllowed(event, row.notification_id, row.tenant_id, row.subscription_id)) {
    return recorded('skipped', await TenantPushDeliveryRepository.markSkipped(event, { ...guard, reason: 'qa_recipient_blocked' }))
  }

  const endpoint = normalizedEndpoint(row.endpoint)
  if (!endpoint) {
    return recorded('failed', await TenantPushDeliveryRepository.markFailed(event, { ...guard, errorCode: 'endpoint_not_allowed' }))
  }

  const result = await TenantWebPushAdapter.send({
    endpoint,
    p256dh: row.p256dh,
    auth: row.auth_secret,
    payload: pushPayload(row.notification_id),
    topic: pushTopic(row.notification_id),
    vapid: context.vapid,
  })
  const outcome = classifyPushResult(result)

  if (outcome.action === 'accepted') {
    return recorded('accepted', await TenantPushDeliveryRepository.markAccepted(event, {
      ...guard,
      subscriptionId: row.subscription_id,
      bindingVersion: row.binding_version,
      acceptedAt: new Date(Date.now()).toISOString(),
    }))
  }

  if (outcome.action === 'expired') {
    return recorded('expired', await TenantPushDeliveryRepository.markExpired(event, {
      ...guard,
      subscriptionId: row.subscription_id,
      bindingVersion: row.binding_version,
      errorCode: outcome.code,
    }))
  }

  if (outcome.action === 'retry') {
    const plan = planRetry({
      attemptCount: row.attempt_count,
      createdAt: row.created_at,
      eventCreatedAt: row.notification_created_at,
      retryAfterMs: outcome.retryAfterMs,
      now: Date.now(),
      random: Math.random,
    })
    if ('nextAttemptAt' in plan) {
      return recorded('retried', await TenantPushDeliveryRepository.markRetry(event, {
        ...guard,
        nextAttemptAt: plan.nextAttemptAt,
        errorCode: outcome.code,
      }))
    }
    return recorded('failed', await TenantPushDeliveryRepository.markFailed(event, { ...guard, errorCode: plan.failCode }))
  }

  if (outcome.providerAuth) logOperational('provider_auth_rejected', { status: outcome.code })
  return recorded('failed', await TenantPushDeliveryRepository.markFailed(event, { ...guard, errorCode: outcome.code }))
}

async function processBatch(context: DispatchContext, rows: TenantPushClaimedDelivery[]): Promise<DeliveryOutcome[]> {
  const outcomes: DeliveryOutcome[] = []
  let next = 0

  async function worker(): Promise<void> {
    while (next < rows.length) {
      const row = rows[next++]!
      if (Date.now() >= context.deadline) {
        // Not attempted: hand it back without consuming the attempt the claim counted.
        try {
          const released = await TenantPushDeliveryRepository.release(context.event, {
            id: row.id,
            workerId: context.workerId,
            attemptCount: row.attempt_count - 1,
          })
          outcomes.push(recorded('released', released))
        }
        catch {
          logOperational('persist_failed', { stage: 'release' })
          outcomes.push('error')
        }
        continue
      }
      try {
        outcomes.push(await dispatchOne(context, row))
      }
      catch {
        // The lease stays; the job is reclaimed after it expires.
        logOperational('delivery_failed_unexpectedly')
        outcomes.push('error')
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, () => worker()))
  return outcomes
}

export const TenantPushDispatcher = {
  async run(event: H3Event): Promise<TenantPushDispatchResult> {
    const runtime = useRuntimeConfig(event)
    if (!enabled(runtime.tenantPushDispatchEnabled)) return emptyResult('dispatch_disabled')
    // Fan-out/claim are global: keep nonproduction away from real queue leases.
    if (runtime.deploymentEnv !== 'production') return emptyResult('nonproduction_dispatch_blocked')

    const vapid: VapidConfig = {
      subject: String(runtime.vapidSubject ?? ''),
      publicKey: String(runtime.public?.vapidPublicKey ?? ''),
      privateKey: String(runtime.vapidPrivateKey ?? ''),
    }
    if (!vapid.subject || !vapid.publicKey || !vapid.privateKey) return emptyResult('missing_provider_config')
    if (!TenantWebPushAdapter.isValidVapid(vapid)) {
      logOperational('invalid_vapid_config')
      return emptyResult('invalid_provider_config')
    }

    const result = emptyResult(null)
    const context: DispatchContext = {
      event,
      workerId: randomUUID(),
      vapid,
      deadline: Date.now() + TIME_BUDGET_MS,
    }
    const limit = batchSize(runtime.tenantPushDispatchBatchSize)

    result.fanout = await TenantPushDeliveryRepository.fanOut(event, FANOUT_LIMIT)

    while (Date.now() < context.deadline) {
      const rows = await TenantPushDeliveryRepository.claim(event, context.workerId, limit, LEASE_SECONDS)
      result.claimed += rows.length
      for (const outcome of await processBatch(context, rows)) {
        if (outcome === 'skipped') result.skippedDeliveries += 1
        else if (outcome === 'error') result.errors += 1
        else result[outcome] += 1
      }
      if (rows.length < limit) break
    }

    return result
  },
}
