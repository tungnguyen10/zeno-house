import { portalToday } from '~/utils/tenant-portal/invoice-state'

const DAY_MS = 86_400_000
const RENEWAL_WINDOW_DAYS = 60

export interface ContractEndNotice {
  daysLeft: number
  label: string
}

/** Countdown for an active contract that ends within the renewal window. */
export function contractEndNotice(endDate: string | null | undefined, today = portalToday()): ContractEndNotice | null {
  if (!endDate) return null
  const daysLeft = Math.round((Date.parse(`${endDate.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS)
  if (Number.isNaN(daysLeft) || daysLeft < 0 || daysLeft > RENEWAL_WINDOW_DAYS) return null
  return {
    daysLeft,
    label: daysLeft === 0 ? 'Kết thúc hôm nay' : `Còn ${daysLeft} ngày`,
  }
}
