import { describe, expect, it } from 'vitest'
import { archiveName, backupPrefixes, vnDate } from '../../scripts/backup/naming.mjs'

describe('backup naming', () => {
  it('uses Vietnam date across the UTC boundary', () => {
    const satNightUtc = new Date('2026-12-19T19:00:00Z') // 02:00 Sunday 20/12 in Vietnam
    expect(vnDate(satNightUtc)).toEqual({ y: 2026, m: 12, d: 20, weekday: 0 })
    expect(archiveName(satNightUtc)).toBe('zeno-backup-20261220.tar.zst.age')
    expect(backupPrefixes(satNightUtc)).toEqual(['daily', 'weekly'])
  })

  it('adds monthly on the 1st (Vietnam date)', () => {
    expect(backupPrefixes(new Date('2026-12-31T19:00:00Z'))).toEqual(['daily', 'monthly'])
  })

  it('plain weekday is daily only', () => {
    expect(backupPrefixes(new Date('2026-12-16T19:00:00Z'))).toEqual(['daily'])
  })

  it('Sunday the 1st gets all three', () => {
    expect(backupPrefixes(new Date('2027-07-31T19:00:00Z'))).toEqual(['daily', 'weekly', 'monthly'])
  })

  it('pads single-digit month and day', () => {
    expect(archiveName(new Date('2027-03-04T03:00:00Z'))).toBe('zeno-backup-20270304.tar.zst.age')
  })
})
