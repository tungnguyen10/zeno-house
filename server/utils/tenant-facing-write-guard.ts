import type { H3Event } from 'h3'
import { BuildingQaRepository } from '../repositories/buildings/qa'
import { isNonprodDbAcknowledged, warnIfProductionOutsideVercel } from './runtime-identity'

export type TenantFacingWriteAction =
  | 'invoice.issue'
  | 'invoice.issue_and_pay'
  | 'invoice.reissue'
  | 'checkout.issue_final'
  | 'checkout.confirm'
  | 'invoice_email.enqueue'
  | 'invoice_email.resend'
  | 'announcement.publish'

export const NONPROD_WRITE_BLOCKED = 'NONPROD_WRITE_BLOCKED'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const EMAIL_ACTIONS = new Set<TenantFacingWriteAction>(['invoice_email.enqueue', 'invoice_email.resend'])

const DB_UNKNOWN_MESSAGE = 'Chưa xác nhận DB đích của môi trường thử (NUXT_NONPROD_DB_REF), nên thao tác ghi bị chặn.'

function blockedMessage(action: TenantFacingWriteAction, dbAcknowledged: boolean): string {
  if (!dbAcknowledged) return DB_UNKNOWN_MESSAGE
  if (action === 'announcement.publish') {
    return 'Môi trường phát triển không được gửi thông báo cho người thuê của tòa nhà thật.'
  }
  return EMAIL_ACTIONS.has(action)
    ? 'Môi trường phát triển không được gửi email hóa đơn cho tòa nhà thật.'
    : 'Môi trường phát triển không được phát hành hóa đơn cho tòa nhà thật.'
}

function allowlistedBuildingIds(raw: unknown): Set<string> {
  return new Set(
    String(raw ?? '')
      .split(',')
      .map(value => value.trim().toLowerCase())
      .filter(value => UUID_PATTERN.test(value)),
  )
}

async function isBuildingWriteAllowed(
  event: H3Event,
  buildingId: string,
  policy: 'qa-only' | 'qa-or-allowlisted',
): Promise<boolean> {
  const config = useRuntimeConfig(event)
  if (config.deploymentEnv === 'production') {
    warnIfProductionOutsideVercel(config)
    return true
  }
  if (!isNonprodDbAcknowledged(config)) {
    console.warn('[NONPROD_DB_UNKNOWN]')
    return false
  }
  const normalized = String(buildingId ?? '').trim().toLowerCase()
  if (!UUID_PATTERN.test(normalized)) return false
  if (policy === 'qa-or-allowlisted' && allowlistedBuildingIds(config.nonprodWriteBuildingIds).has(normalized)) return true
  // A lookup failure propagates, so the write is refused rather than allowed.
  return BuildingQaRepository.isQaBuilding(event, normalized)
}

/** General building mutations can use the explicit nonproduction allowlist. */
export function isTenantFacingWriteAllowed(event: H3Event, buildingId: string): Promise<boolean> {
  return isBuildingWriteAllowed(event, buildingId, 'qa-or-allowlisted')
}

/**
 * Invoice writes and notifications can enqueue work for a production worker on the shared database.
 * Outside production require the persisted QA flag, which the worker uses to enforce recipient safety.
 * Services must pass a server-resolved, authorized building ID before any write.
 */
export async function assertTenantFacingWriteAllowed(
  event: H3Event,
  buildingId: string,
  action: TenantFacingWriteAction,
): Promise<void> {
  if (await isBuildingWriteAllowed(event, buildingId, 'qa-only')) return
  console.warn('[NONPROD_WRITE_BLOCKED]', { action, buildingId })
  throw createError({
    statusCode: 403,
    data: { error: { code: NONPROD_WRITE_BLOCKED, message: blockedMessage(action, isNonprodDbAcknowledged(useRuntimeConfig(event))) } },
  })
}

/** Returns the user-facing message when `error` came from this guard, otherwise null. */
export function tenantFacingWriteBlockedMessage(error: unknown): string | null {
  const envelope = (error as { data?: { error?: { code?: unknown, message?: unknown } } } | null)?.data?.error
  return envelope?.code === NONPROD_WRITE_BLOCKED && typeof envelope.message === 'string' ? envelope.message : null
}
