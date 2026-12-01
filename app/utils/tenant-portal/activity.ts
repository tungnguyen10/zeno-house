import { formatTimeHHmm, formatViDate } from '~/utils/format/time'
import { portalToday } from '~/utils/tenant-portal/invoice-state'

const DAY_MS = 86_400_000

/** Short Vietnam-clock timestamp for the home activity list. */
export function portalActivityTime(value: string, now: Date = new Date()): string {
  const day = portalToday(new Date(value))
  const time = formatTimeHHmm(value)
  if (day === portalToday(now)) return `Hôm nay, ${time}`
  if (day === portalToday(new Date(now.getTime() - DAY_MS))) return `Hôm qua, ${time}`
  return `${formatViDate(value)}, ${time}`
}
