import type {
  BillingDraftBlocker,
  BillingDraftGridRow,
  BillingDraftWarning,
} from '~/types/billing'
import type {
  BillingBlockerCode,
  BillingWarningCode,
  MeterType,
} from '~/utils/constants/billing'
import { buildingSettingsPath, contractPath, invoicePath } from '~/utils/routes/operational'

export const BILLING_EXCEPTION_LABELS: Record<BillingBlockerCode | BillingWarningCode, string> = {
  checkout_required: 'Cần quyết toán trả phòng',
  missing_current_reading: 'Thiếu chỉ số kỳ này',
  missing_previous_reading: 'Thiếu chỉ số kỳ trước',
  missing_electricity_rate: 'Chưa cấu hình giá điện',
  missing_water_rate: 'Chưa cấu hình giá nước',
  negative_consumption: 'Chỉ số mới nhỏ hơn kỳ trước',
  tiered_electricity_unsupported: 'Chưa hỗ trợ điện bậc thang',
  duplicate_invoice: 'Đã có hóa đơn trong kỳ',
  missing_billing_reference: 'Thiếu lý do điều chỉnh',
  usage_override_applied: 'Đang áp dụng điều chỉnh tiêu thụ',
  handover_fallback_previous: 'Dùng số bàn giao làm chỉ số kỳ trước',
  occupant_fallback_to_contract: 'Dùng số người trên hợp đồng',
}

export type DraftExceptionTarget =
  | { kind: 'reading', meterType: MeterType }
  | { kind: 'override', meterType: MeterType | null }
  | { kind: 'detail' }
  | { kind: 'link', href: string }

export interface DraftExceptionItem {
  id: string
  severity: 'blocker' | 'warning'
  code: string
  label: string
  message: string
  rowKey: string
  roomNumber: string | null
  tenantName: string | null
  meterType: MeterType | null
  target: DraftExceptionTarget
  actionLabel: string
}

type ExceptionEntry = BillingDraftBlocker | BillingDraftWarning

const SKIPPED_STATUSES = new Set(['issued', 'paid', 'partial'])

export function exceptionMeter(entry: ExceptionEntry): MeterType | null {
  const meta = entry.meta?.meter_type
  if (meta === 'electricity' || meta === 'water') return meta
  const message = entry.message.toLowerCase()
  if (message.includes('điện')) return 'electricity'
  if (message.includes('nước')) return 'water'
  return null
}

function actionLabelFor(code: string): string {
  switch (code) {
    case 'missing_current_reading': return 'Nhập chỉ số'
    case 'missing_previous_reading':
    case 'negative_consumption':
    case 'missing_billing_reference':
    case 'usage_override_applied': return 'Điều chỉnh chỉ số'
    case 'missing_electricity_rate':
    case 'missing_water_rate':
    case 'tiered_electricity_unsupported': return 'Mở cài đặt giá'
    case 'checkout_required': return 'Quyết toán'
    case 'duplicate_invoice': return 'Xem hóa đơn'
    case 'occupant_fallback_to_contract': return 'Xem người ở'
    default: return 'Xem chi tiết'
  }
}

function labelFor(code: BillingBlockerCode | BillingWarningCode, meter: MeterType | null): string {
  const base = BILLING_EXCEPTION_LABELS[code] ?? code
  if (!meter) return base
  return `${base} · ${meter === 'electricity' ? 'Điện' : 'Nước'}`
}

function targetFor(
  entry: ExceptionEntry,
  row: BillingDraftGridRow,
  meter: MeterType | null,
  ctx: { buildingId: string },
): DraftExceptionTarget {
  const contractHref = () => contractPath({ id: row.contractId ?? row.key, contractCode: row.contractCode })

  switch (entry.code) {
    case 'missing_current_reading': {
      const cell = meter ? row[meter] : null
      return meter && row.editable && cell?.editable
        ? { kind: 'reading', meterType: meter }
        : { kind: 'detail' }
    }
    case 'missing_previous_reading':
    case 'negative_consumption':
    case 'missing_billing_reference':
    case 'usage_override_applied':
      return row.editable ? { kind: 'override', meterType: meter } : { kind: 'detail' }
    case 'missing_electricity_rate':
    case 'missing_water_rate':
    case 'tiered_electricity_unsupported':
      return ctx.buildingId
        ? { kind: 'link', href: `${buildingSettingsPath({ id: ctx.buildingId })}#basics` }
        : { kind: 'detail' }
    case 'checkout_required':
      return { kind: 'link', href: row.checkoutHref || `${contractHref()}#checkout` }
    case 'duplicate_invoice': {
      const invoiceId = entry.meta?.invoice_id
      return typeof invoiceId === 'string' && invoiceId
        ? { kind: 'link', href: invoicePath({ id: invoiceId }) }
        : { kind: 'detail' }
    }
    case 'occupant_fallback_to_contract':
      return { kind: 'link', href: `${contractHref()}#occupants` }
    default:
      return { kind: 'detail' }
  }
}

export function buildDraftExceptions(
  rows: BillingDraftGridRow[],
  ctx: { buildingId: string },
): DraftExceptionItem[] {
  const items = new Map<string, DraftExceptionItem>()

  for (const row of rows) {
    if (row.rowType === 'vacant_baseline' || SKIPPED_STATUSES.has(row.status)) continue

    const entries: Array<[DraftExceptionItem['severity'], ExceptionEntry]> = [
      ...row.blockers.map((entry): [DraftExceptionItem['severity'], ExceptionEntry] => ['blocker', entry]),
      ...row.warnings.map((entry): [DraftExceptionItem['severity'], ExceptionEntry] => ['warning', entry]),
    ]

    for (const [severity, entry] of entries) {
      const meter = exceptionMeter(entry)
      const id = `${row.key}:${severity}:${entry.code}:${meter ?? '-'}`
      if (items.has(id)) continue
      items.set(id, {
        id,
        severity,
        code: entry.code,
        label: labelFor(entry.code, meter),
        message: entry.message,
        rowKey: row.key,
        roomNumber: row.roomNumber,
        tenantName: row.tenantName,
        meterType: meter,
        target: targetFor(entry, row, meter, ctx),
        actionLabel: actionLabelFor(entry.code),
      })
    }
  }

  return [...items.values()].sort((a, b) =>
    (a.severity === b.severity ? 0 : a.severity === 'blocker' ? -1 : 1)
    || (a.roomNumber ?? '').localeCompare(b.roomNumber ?? '', 'vi', { numeric: true })
    || a.code.localeCompare(b.code),
  )
}
