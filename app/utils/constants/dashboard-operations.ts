import type { PendingOperation } from '~/types/dashboard'
import { formatPeriodDisplay, parsePeriodString } from '~/utils/format/period'

export const PENDING_OPERATION_LABEL: Record<PendingOperation['type'], string> = {
  missing_readings: 'Chưa chốt số',
  unissued_invoices: 'Chưa phát hành',
  overdue_invoices: 'Quá hạn',
  expired_contracts: 'Hợp đồng quá hạn',
}

export const PENDING_OPERATION_SEVERITY_DOT_CLASS: Record<PendingOperation['severity'], string> = {
  danger: 'bg-error-vivid shadow-[0_0_0_3px_rgba(255,69,58,0.15)]',
  warning: 'bg-warning shadow-[0_0_0_3px_rgba(255,181,57,0.15)]',
  info: 'bg-cyan shadow-[0_0_0_3px_rgba(0,229,255,0.15)]',
}

export function pendingOperationLabel(type: PendingOperation['type']): string {
  return PENDING_OPERATION_LABEL[type]
}

export function pendingOperationSeverityDotClass(severity: PendingOperation['severity']): string {
  return PENDING_OPERATION_SEVERITY_DOT_CLASS[severity]
}

/** Overdue debt over several periods and expired contracts are labelled from the oldest month, e.g. "Từ 10/2026". */
export function pendingOperationPeriodLabel(
  item: Pick<PendingOperation, 'type' | 'period' | 'periodCount'>,
): string {
  if (item.type === 'expired_contracts' || (item.type === 'overdue_invoices' && (item.periodCount ?? 1) > 1)) {
    const parsed = parsePeriodString(item.period)
    if (parsed) return `Từ ${String(parsed.month).padStart(2, '0')}/${parsed.year}`
  }
  return formatPeriodDisplay(item.period) ?? ''
}
