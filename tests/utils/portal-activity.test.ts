import { describe, expect, it } from 'vitest'
import { portalActivityTime } from '~/utils/tenant-portal/activity'

describe('portalActivityTime', () => {
  // 03:00 UTC on 1 Dec is 10:00 in Vietnam.
  const now = new Date('2026-12-01T03:00:00Z')

  it('names today and yesterday by the Vietnam calendar', () => {
    expect(portalActivityTime('2026-12-01T02:20:00Z', now)).toBe('Hôm nay, 09:20')
    // 17:30 UTC on 30 Nov is already 00:30 on 1 Dec in Vietnam.
    expect(portalActivityTime('2026-11-30T17:30:00Z', now)).toBe('Hôm nay, 00:30')
    expect(portalActivityTime('2026-11-30T07:30:00Z', now)).toBe('Hôm qua, 14:30')
  })

  it('falls back to the date for older activity', () => {
    expect(portalActivityTime('2026-11-20T07:30:00Z', now)).toBe('20/11/2026, 14:30')
  })
})
