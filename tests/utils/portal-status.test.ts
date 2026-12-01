import { describe, expect, it } from 'vitest'
import { PORTAL_STATUS_STYLES } from '~/utils/constants/portal-status'

describe('portal invoice status semantics', () => {
  it('never colors an unpaid, not-overdue invoice red or amber', () => {
    expect(PORTAL_STATUS_STYLES.issued.tone).toBe('accent')
    expect(PORTAL_STATUS_STYLES.issued.className).toContain('bg-portal-accent-soft')
    expect(PORTAL_STATUS_STYLES.issued.className).not.toMatch(/danger|warning/)
  })

  it('maps partial to warning, overdue to danger, paid to positive and void to neutral', () => {
    expect(PORTAL_STATUS_STYLES.partial.tone).toBe('warning')
    expect(PORTAL_STATUS_STYLES.overdue.tone).toBe('danger')
    expect(PORTAL_STATUS_STYLES.paid.tone).toBe('positive')
    expect(PORTAL_STATUS_STYLES.void.tone).toBe('neutral')
  })
})
