import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => {
  try {
    return readFileSync(resolve(process.cwd(), path), 'utf8')
  }
  catch {
    return ''
  }
}

const sql = read('supabase/migrations/20261206090000_building_management_contact.sql')
const verification = read('supabase/verification/building_management_contact.sql')
const code = sql.replace(/--[^\n]*/g, '')

describe('building management contact migration (D7)', () => {
  it('runs in one bounded transaction and reloads the API schema', () => {
    expect(code).toMatch(/^\s*begin;/)
    expect(code).toContain("set local lock_timeout = '5s';")
    expect(code).toMatch(/notify pgrst, 'reload schema';\s*commit;\s*$/)
  })

  it('adds two optional text columns without touching existing rows', () => {
    expect(code).toMatch(/alter table public\.buildings\s+add column if not exists management_contact_phone text null,\s+add column if not exists management_contact_zalo text null;/)
    expect(code).not.toMatch(/\bupdate\s+public\.buildings\b/i)
    expect(code).not.toMatch(/\bdrop\s+(table|column)\b/i)
  })

  it('only accepts normalised Vietnamese phone numbers', () => {
    for (const column of ['management_contact_phone', 'management_contact_zalo']) {
      expect(code).toMatch(new RegExp(`constraint buildings_${column}_format\\s+check \\(${column} is null or ${column} ~ '\\^0\\[0-9\\]\\{9\\}\\$'\\)`))
    }
    // Re-runnable: constraints are dropped first so a partial apply can be retried.
    expect(code).toContain('drop constraint if exists buildings_management_contact_phone_format')
    expect(code).toContain('drop constraint if exists buildings_management_contact_zalo_format')
  })

  it('grants nothing new to browser roles', () => {
    expect(code).not.toMatch(/\bgrant\b/i)
  })

  it('ships a read-only verification script for both columns and constraints', () => {
    expect(verification).toContain('management_contact_phone')
    expect(verification).toContain('management_contact_zalo')
    expect(verification).toContain('buildings_management_contact_phone_format')
    expect(verification).toContain('buildings_management_contact_zalo_format')
    expect(verification).toMatch(/rollback;\s*$/)
    expect(verification).not.toMatch(/\bcommit;/)
  })
})
