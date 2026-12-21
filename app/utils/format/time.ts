// Every formatter pins Vietnam time: SSR runs in UTC, and a device in another
// zone must still show the time the building operates on.
export const VIETNAM_TIME_ZONE = 'Asia/Ho_Chi_Minh'

function toDate(input: string | Date | null | undefined): Date | null {
  if (!input) return null
  const date = typeof input === 'string' ? new Date(input) : input
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatViDate(value: string | Date | null | undefined): string {
  const date = toDate(value)
  if (!date) return ''
  return date.toLocaleDateString('vi-VN', { timeZone: VIETNAM_TIME_ZONE })
}

export function formatTimeHHmm(input: string | Date | null | undefined): string {
  const date = toDate(input)
  if (!date) return ''
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: VIETNAM_TIME_ZONE,
  }).format(date)
}

export function formatDateTimeShort(input: string | Date | null | undefined): string {
  const date = toDate(input)
  if (!date) return ''
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: VIETNAM_TIME_ZONE,
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? ''
  return `${part('day')}/${part('month')} ${part('hour')}:${part('minute')}`
}

/** `HH:mm dd/MM/yyyy` in Vietnam time (the as-of label of sourced AI answers). */
export function formatTimeAndDateVi(input: string | Date | null | undefined): string {
  const date = toDate(input)
  if (!date) return ''
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: VIETNAM_TIME_ZONE,
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? ''
  return `${part('hour')}:${part('minute')} ${part('day')}/${part('month')}/${part('year')}`
}
