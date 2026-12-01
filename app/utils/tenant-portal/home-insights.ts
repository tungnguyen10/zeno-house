import { VIETNAM_TIME_ZONE } from '~/utils/format/time'
import { portalToday } from '~/utils/tenant-portal/invoice-state'

const DAY_MS = 86_400_000

function dayNumber(iso: string | null | undefined): number | null {
  const time = iso ? Date.parse(iso.slice(0, 10)) : Number.NaN
  return Number.isFinite(time) ? Math.round(time / DAY_MS) : null
}

/** Vietnamese names put the given name last; greet by it. */
export function portalGivenName(fullName: string | null | undefined): string | null {
  const parts = fullName?.trim().split(/\s+/).filter(Boolean) ?? []
  return parts.at(-1) ?? null
}

/** Elapsed share of a date range and whole days left, on calendar days (not clock time). */
export function portalTermProgress(
  start: string | null | undefined,
  end: string | null | undefined,
  today: string = portalToday(),
): { percent: number; remainingDays: number } | null {
  const from = dayNumber(start)
  const to = dayNumber(end)
  const now = dayNumber(today)
  if (from === null || to === null || now === null || to <= from) return null
  const percent = Math.min(100, Math.max(0, Math.round(((now - from) / (to - from)) * 100)))
  return { percent, remainingDays: to - now }
}

export function portalRemainingLabel(days: number): string {
  if (days < 0) return 'Đã kết thúc'
  if (days === 0) return 'Kết thúc hôm nay'
  if (days >= 60) return `Còn ${Math.round(days / 30)} tháng`
  return `Còn ${days} ngày`
}

/** Newest month against the average of the earlier displayed months (chronological input). */
export function portalMonthTrend(totals: number[]): { current: number; previousAverage: number; deltaPercent: number | null } | null {
  if (totals.length < 2) return null
  const current = totals.at(-1)!
  const earlier = totals.slice(0, -1)
  const previousAverage = Math.round(earlier.reduce((sum, value) => sum + value, 0) / earlier.length)
  // A single earlier month (often a partial first bill) is not a baseline worth a percentage.
  const deltaPercent = earlier.length >= 2 && previousAverage > 0 ? Math.round(((current - previousAverage) / previousAverage) * 100) : null
  return { current, previousAverage, deltaPercent }
}

const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']

export interface PortalTodayParts {
  weekday: string
  day: number
  month: number
  year: number
  iso: string
  label: string
}

export function portalTodayParts(now: Date = new Date()): PortalTodayParts {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: VIETNAM_TIME_ZONE, weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric',
  }).formatToParts(now).map(part => [part.type, part.value]))
  const weekday = WEEKDAYS[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(String(parts.weekday))]!
  const day = Number(parts.day)
  const month = Number(parts.month)
  const year = Number(parts.year)
  return {
    weekday, day, month, year,
    iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    label: `${weekday}, ngày ${day} tháng ${month} năm ${year}`,
  }
}

export function portalTodayLabel(now: Date = new Date()): string {
  return portalTodayParts(now).label
}

/** Coarse part of the Vietnam day, for the greeting glyph. */
export function portalDaypart(now: Date = new Date()): 'morning' | 'day' | 'evening' {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: VIETNAM_TIME_ZONE }).format(now))
  if (hour < 11) return 'morning'
  if (hour < 18) return 'day'
  return 'evening'
}
