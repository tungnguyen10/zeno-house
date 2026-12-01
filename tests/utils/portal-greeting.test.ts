import { describe, expect, it } from 'vitest'
import { portalGreeting } from '../../app/utils/tenant-portal/greeting'

describe('portalGreeting', () => {
  it('greets by the Vietnam clock, not the server clock', () => {
    // 13:00 UTC is 20:00 in Vietnam.
    expect(portalGreeting(new Date('2026-07-09T13:00:00Z'))).toBe('Chào buổi tối')
    // 01:30 UTC is 08:30 in Vietnam.
    expect(portalGreeting(new Date('2026-07-09T01:30:00Z'))).toBe('Chào buổi sáng')
    expect(portalGreeting(new Date('2026-07-09T05:00:00Z'))).toBe('Chào buổi trưa')
    expect(portalGreeting(new Date('2026-07-09T08:00:00Z'))).toBe('Chào buổi chiều')
  })
})
