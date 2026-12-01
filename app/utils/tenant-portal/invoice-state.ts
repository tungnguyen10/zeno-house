import type { TenantInvoiceListItem } from '~/types/tenant-portal'
import { formatViDate } from '~/utils/format/time'

type InvoiceStateInput = Pick<TenantInvoiceListItem, 'status' | 'balanceAmount' | 'dueDate' | 'overdueDate'>

export function portalToday(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date)
}

/** A void invoice never requests payment, including historical non-zero balances. */
export function portalInvoiceState(invoice: InvoiceStateInput, today = portalToday()) {
  const outstanding = invoice.balanceAmount > 0
    && ['issued', 'partial', 'overdue'].includes(invoice.status)
  const overdue = outstanding && Boolean(invoice.overdueDate && today > invoice.overdueDate)
  const inGrace = outstanding && Boolean(
    invoice.dueDate && invoice.overdueDate && invoice.dueDate < today && today <= invoice.overdueDate,
  )
  const displayStatus: TenantInvoiceListItem['status'] = overdue ? 'overdue' : invoice.status
  return {
    displayStatus,
    outstanding,
    overdue,
    inGrace,
    dueLabel: invoice.dueDate ? formatViDate(invoice.dueDate) : 'Chưa có hạn thanh toán',
    graceLabel: inGrace ? `Đang trong thời gian gia hạn đến ${formatViDate(invoice.overdueDate)}` : null,
  }
}

const DAY_MS = 86_400_000
const DUE_SOON_DAYS = 5

/** Days left (or passed) on an outstanding invoice, toned by how urgent it is. */
export function portalDueCountdown(invoice: InvoiceStateInput, today = portalToday()) {
  const state = portalInvoiceState(invoice, today)
  if (!state.outstanding || !invoice.dueDate) return null
  const days = Math.round((Date.parse(invoice.dueDate) - Date.parse(today)) / DAY_MS)
  if (state.overdue) return { text: `quá hạn ${-days} ngày`, tone: 'late' as const }
  if (days < 0) return { text: `đã qua hạn ${-days} ngày`, tone: 'soon' as const }
  if (days === 0) return { text: 'đến hạn hôm nay', tone: 'soon' as const }
  return { text: `còn ${days} ngày`, tone: days <= DUE_SOON_DAYS ? 'soon' as const : 'neutral' as const }
}
