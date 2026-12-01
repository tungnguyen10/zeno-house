import type { TenantContractAmendmentSummary } from '~/types/contract-amendments'
import type { ContractStatus } from '~/types/contracts'
import type { TenantSupportRequestStatus } from '~/types/tenant-portal'
import type { InvoiceStatus } from '~/utils/constants/billing'

export type PortalStatus = InvoiceStatus | TenantSupportRequestStatus
export type PortalStatusTone = 'neutral' | 'positive' | 'warning' | 'accent' | 'danger'
export type PortalStatementAccent = 'paid' | 'due' | 'overdue'

interface PortalStatusStyle {
  label: string
  tone: PortalStatusTone
  className: string
}

export const PORTAL_STATUS_STYLES = {
  draft: {
    label: 'Nháp',
    tone: 'neutral',
    className: 'bg-portal-surface-muted text-portal-body',
  },
  issued: {
    label: 'Chưa thanh toán',
    tone: 'accent',
    className: 'bg-portal-accent-soft text-portal-accent',
  },
  partial: {
    label: 'Thanh toán một phần',
    tone: 'warning',
    className: 'bg-portal-warning/10 text-portal-warning-ink',
  },
  paid: {
    label: 'Đã thanh toán',
    tone: 'positive',
    className: 'bg-portal-positive/10 text-portal-positive-ink',
  },
  overdue: {
    label: 'Quá hạn',
    tone: 'danger',
    className: 'bg-portal-danger/10 text-portal-danger-ink',
  },
  void: {
    label: 'Đã hủy',
    tone: 'neutral',
    className: 'bg-portal-surface-muted text-portal-body',
  },
  new: {
    label: 'Mới gửi',
    tone: 'warning',
    className: 'bg-portal-warning/10 text-portal-warning-ink',
  },
  in_progress: {
    label: 'Đang xử lý',
    tone: 'accent',
    className: 'bg-portal-accent-soft text-portal-accent',
  },
  resolved: {
    label: 'Đã xử lý',
    tone: 'positive',
    className: 'bg-portal-positive/10 text-portal-positive-ink',
  },
} satisfies Record<PortalStatus, PortalStatusStyle>

/** Contract and amendment states share the same tone vocabulary as invoices/requests. */
export const PORTAL_CONTRACT_STATUS_STYLES = {
  active: { label: 'Đang hiệu lực', tone: 'positive', className: 'bg-portal-positive/10 text-portal-positive-ink' },
  expired: { label: 'Đã hết hạn', tone: 'warning', className: 'bg-portal-warning/10 text-portal-warning-ink' },
  terminated: { label: 'Đã chấm dứt', tone: 'danger', className: 'bg-portal-danger/10 text-portal-danger-ink' },
  renewed: { label: 'Đã gia hạn', tone: 'accent', className: 'bg-portal-accent-soft text-portal-accent' },
} satisfies Record<ContractStatus, PortalStatusStyle>

export const PORTAL_AMENDMENT_STATUS_STYLES = {
  scheduled: { label: 'Sắp hiệu lực', tone: 'warning', className: 'bg-portal-warning/10 text-portal-warning-ink' },
  applied: { label: 'Đang áp dụng', tone: 'positive', className: 'bg-portal-positive/10 text-portal-positive-ink' },
} satisfies Record<TenantContractAmendmentSummary['status'], PortalStatusStyle>

export function portalInvoiceStatementAccent(status: InvoiceStatus): PortalStatementAccent {
  if (status === 'paid') return 'paid'
  if (status === 'overdue') return 'overdue'
  return 'due'
}
