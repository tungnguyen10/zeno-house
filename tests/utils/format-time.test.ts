import { describe, expect, it } from 'vitest'
import { formatDateTimeShort, formatTimeHHmm, formatViDate } from '../../app/utils/format/time'

// Instants chosen so UTC and Vietnam (UTC+7) fall on different hours or days:
// server-side rendering runs in UTC and must show the same text as the device.
describe('Vietnam-pinned time formatters', () => {
  it('formats the calendar date in Vietnam time', () => {
    expect(formatViDate('2026-07-09T20:30:00Z')).toBe('10/7/2026')
    expect(formatViDate('2026-07-10')).toBe('10/7/2026')
  })

  it('formats the clock time in Vietnam time', () => {
    expect(formatTimeHHmm('2026-07-09T13:05:00Z')).toBe('20:05')
  })

  it('formats the short date-time in Vietnam time', () => {
    expect(formatDateTimeShort('2026-06-26T20:30:00Z')).toMatch(/^27\/06,?\s+03:30$/)
  })
})
