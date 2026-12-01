import { VIETNAM_TIME_ZONE } from '~/utils/format/time'

/** Greeting by the Vietnam clock so SSR (UTC) and the device render the same text. */
export function portalGreeting(now: Date = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    hourCycle: 'h23',
    timeZone: VIETNAM_TIME_ZONE,
  }).format(now))
  if (hour < 11) return 'Chào buổi sáng'
  if (hour < 14) return 'Chào buổi trưa'
  if (hour < 18) return 'Chào buổi chiều'
  return 'Chào buổi tối'
}
