import { describe, expect, it } from 'vitest'
import { defaultPlanStart } from '~/utils/profit-sharing/period'

const nov = { year: 2026, month: 11 }

describe('defaultPlanStart', () => {
  it('keeps the viewed month when nothing is allocated', () => {
    expect(defaultPlanStart(nov, null)).toEqual(nov)
  })

  it('keeps the viewed month when the latest allocation is earlier', () => {
    expect(defaultPlanStart(nov, { year: 2026, month: 9 })).toEqual(nov)
  })

  it('starts the month after the viewed month when the viewed month is allocated', () => {
    expect(defaultPlanStart(nov, nov)).toEqual({ year: 2026, month: 12 })
  })

  it('starts after a later allocation, never on or before it', () => {
    expect(defaultPlanStart({ year: 2026, month: 10 }, nov)).toEqual({ year: 2026, month: 12 })
  })

  it('rolls December over to January of the next year', () => {
    expect(defaultPlanStart({ year: 2026, month: 3 }, { year: 2026, month: 12 })).toEqual({ year: 2027, month: 1 })
  })
})
