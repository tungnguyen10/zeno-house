import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findUtilityBlocker } from '../../../server/services/billing/grid'

const METER_CODES = [
  'MISSING_CURRENT_READING', 'MISSING_PREVIOUS_READING', 'NEGATIVE_CONSUMPTION', 'MISSING_ELECTRICITY_RATE',
  'TIERED_ELECTRICITY_UNSUPPORTED', 'MISSING_WATER_RATE', 'USAGE_OVERRIDE_APPLIED', 'HANDOVER_FALLBACK_PREVIOUS',
  'OCCUPANT_FALLBACK_TO_CONTRACT',
]

describe('draft meter meta', () => {
  it('every meter-scoped push in drafts.ts sets meta.meter_type', () => {
    const source = readFileSync(resolve(process.cwd(), 'server/services/billing/drafts.ts'), 'utf8')
    const pushes = source.split(/code: BILLING_(?:BLOCKER|WARNING)_CODES\./).slice(1)
    const meterPushes = pushes.filter(chunk => METER_CODES.some(code => chunk.startsWith(`${code},`)))
    // 9 electricity + 8 water pushes (no tiered water code)
    expect(meterPushes.length).toBeGreaterThanOrEqual(17)
    for (const chunk of meterPushes) expect(chunk.slice(0, chunk.indexOf('})\n')), chunk.slice(0, 40)).toContain('meter_type')
  })

  it('findUtilityBlocker trusts meta before message text', () => {
    const blockers = [{ code: 'missing_current_reading', message: 'Thiếu chỉ số điện kỳ này', meta: { meter_type: 'water' } }] as never
    expect(findUtilityBlocker(blockers, 'water')).toBe('missing_current_reading')
    expect(findUtilityBlocker(blockers, 'electricity')).toBeNull()
  })

  it('falls back to the message for drafts without meta', () => {
    const blockers = [{ code: 'missing_previous_reading', message: 'Thiếu chỉ số nước kỳ trước' }] as never
    expect(findUtilityBlocker(blockers, 'water')).toBe('missing_previous_reading')
  })
})
