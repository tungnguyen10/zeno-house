import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('P05-3 same-month turnover fixture', () => {
  const raw = readFileSync('supabase/tests/p05-3-same-month-turnover.sql', 'utf8')
  const sql = raw.replace(/--.*$/gm, '').toLowerCase().trim()

  it('is a rollback-only transaction', () => {
    expect(sql.startsWith('begin;')).toBe(true)
    expect(sql.endsWith('rollback;')).toBe(true)
    expect(sql).not.toMatch(/\bcommit\b/)
  })

  it('exercises the checkout preview with the turnover readings', () => {
    expect(sql).toContain('contract_checkout_preview')
    for (const reading of ['1200', '1280', '1400'])
      expect(raw).toContain(reading)
  })
})
