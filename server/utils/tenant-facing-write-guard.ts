import type { H3Event } from 'h3'

/**
 * Local development and production share one Supabase database, so any write that issues
 * invoices or sends tenant-facing content (email, announcements) from a non-production app reaches real tenants.
 * Only `deploymentEnv === 'production'` bypasses this guard (fail-closed); elsewhere only
 * buildings listed in `nonprodWriteBuildingIds` (QA buildings) are writable.
 */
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

function blockedMessage(action: TenantFacingWriteAction): string {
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

export function isTenantFacingWriteAllowed(event: H3Event, buildingId: string): boolean {
  const config = useRuntimeConfig(event)
  if (config.deploymentEnv === 'production') return true
  const normalized = String(buildingId ?? '').trim().toLowerCase()
  return UUID_PATTERN.test(normalized) && allowlistedBuildingIds(config.nonprodWriteBuildingIds).has(normalized)
}

/** Call in services before any repository/RPC write; `buildingId` must be resolved server-side. */
export function assertTenantFacingWriteAllowed(
  event: H3Event,
  buildingId: string,
  action: TenantFacingWriteAction,
): void {
  if (isTenantFacingWriteAllowed(event, buildingId)) return
  console.warn('[NONPROD_WRITE_BLOCKED]', { action, buildingId })
  throw createError({
    statusCode: 403,
    data: { error: { code: NONPROD_WRITE_BLOCKED, message: blockedMessage(action) } },
  })
}

/** Returns the user-facing message when `error` came from this guard, otherwise null. */
export function tenantFacingWriteBlockedMessage(error: unknown): string | null {
  const envelope = (error as { data?: { error?: { code?: unknown, message?: unknown } } } | null)?.data?.error
  return envelope?.code === NONPROD_WRITE_BLOCKED && typeof envelope.message === 'string' ? envelope.message : null
}
