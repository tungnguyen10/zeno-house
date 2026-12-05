import { describe, expect, it } from 'vitest'
import { sectionFromHash } from '~/utils/contracts/section-hash'

const known = ['overview', 'documents', 'payments', 'meter-readings'] as const

describe('sectionFromHash', () => {
  it('accepts a known section with or without #', () => {
    expect(sectionFromHash('#payments', known)).toBe('payments')
    expect(sectionFromHash('meter-readings', known)).toBe('meter-readings')
  })
  it('rejects unknown, empty and selector-like hashes', () => {
    expect(sectionFromHash('', known)).toBeNull()
    expect(sectionFromHash('#checkout', known)).toBeNull()
    expect(sectionFromHash('#payments"],img', known)).toBeNull()
  })
})
