import { describe, expect, it } from 'vitest'
import {
  portalDaypart,
  portalGivenName,
  portalMonthTrend,
  portalRemainingLabel,
  portalTermProgress,
  portalTodayLabel,
  portalTodayParts,
} from '~/utils/tenant-portal/home-insights'

describe('portalGivenName', () => {
  it('uses the last word of a Vietnamese full name', () => {
    expect(portalGivenName('Diệp Nguyễn Thùy Trang')).toBe('Trang')
    expect(portalGivenName('  An  ')).toBe('An')
  })

  it('returns null without a usable name', () => {
    expect(portalGivenName(null)).toBeNull()
    expect(portalGivenName('   ')).toBeNull()
  })
})

describe('portalTermProgress', () => {
  it('measures elapsed share and remaining whole days on the Vietnam calendar', () => {
    expect(portalTermProgress('2026-11-01', '2026-11-11', '2026-11-06')).toEqual({ percent: 50, remainingDays: 5 })
  })

  it('clamps before the start and after the end', () => {
    expect(portalTermProgress('2026-11-10', '2026-11-20', '2026-11-01')).toEqual({ percent: 0, remainingDays: 19 })
    expect(portalTermProgress('2026-11-01', '2026-11-11', '2026-11-30')).toEqual({ percent: 100, remainingDays: -19 })
  })

  it('returns null for missing or inverted ranges', () => {
    expect(portalTermProgress(null, '2026-11-11', '2026-11-06')).toBeNull()
    expect(portalTermProgress('2026-11-11', '2026-11-01', '2026-11-06')).toBeNull()
    expect(portalTermProgress('2026-11-11', '2026-11-11', '2026-11-06')).toBeNull()
  })
})

describe('portalRemainingLabel', () => {
  it.each([
    [365, 'Còn 12 tháng'],
    [60, 'Còn 2 tháng'],
    [59, 'Còn 59 ngày'],
    [1, 'Còn 1 ngày'],
    [0, 'Kết thúc hôm nay'],
    [-3, 'Đã kết thúc'],
  ])('%i days → %s', (days, label) => {
    expect(portalRemainingLabel(days)).toBe(label)
  })
})

describe('portalMonthTrend', () => {
  it('compares the newest month with the average of the earlier displayed months', () => {
    expect(portalMonthTrend([1_000_000, 3_000_000, 2_400_000])).toEqual({ current: 2_400_000, previousAverage: 2_000_000, deltaPercent: 20 })
  })

  it('needs at least two months and a non-zero baseline', () => {
    expect(portalMonthTrend([5_000_000])).toBeNull()
    expect(portalMonthTrend([])).toBeNull()
    expect(portalMonthTrend([0, 0, 500_000])).toEqual({ current: 500_000, previousAverage: 0, deltaPercent: null })
  })

  it('does not call a single earlier month an average', () => {
    expect(portalMonthTrend([500_000, 5_096_000])).toEqual({ current: 5_096_000, previousAverage: 500_000, deltaPercent: null })
  })
})

describe('portalTodayParts', () => {
  it('splits the Vietnam date for a calendar tile and keeps an ISO value', () => {
    expect(portalTodayParts(new Date('2026-12-01T18:00:00Z'))).toEqual({
      weekday: 'Thứ Tư', day: 2, month: 12, year: 2026, iso: '2026-12-02', label: 'Thứ Tư, ngày 2 tháng 12 năm 2026',
    })
  })
})

describe('portalDaypart', () => {
  it.each([
    ['2026-12-01T23:30:00Z', 'morning'],
    ['2026-12-01T04:00:00Z', 'day'],
    ['2026-12-01T10:00:00Z', 'day'],
    ['2026-12-01T11:00:00Z', 'evening'],
  ])('%s → %s', (iso, part) => {
    expect(portalDaypart(new Date(iso))).toBe(part)
  })
})

describe('portalTodayLabel', () => {
  it('spells out weekday, day, month and year by the Vietnam clock', () => {
    // 2026-12-01 18:00 UTC is already Wednesday 2/12 in Vietnam.
    expect(portalTodayLabel(new Date('2026-12-01T18:00:00Z'))).toBe('Thứ Tư, ngày 2 tháng 12 năm 2026')
    expect(portalTodayLabel(new Date('2026-12-01T03:00:00Z'))).toBe('Thứ Ba, ngày 1 tháng 12 năm 2026')
    expect(portalTodayLabel(new Date('2026-12-31T17:30:00Z'))).toBe('Thứ Sáu, ngày 1 tháng 1 năm 2027')
  })
})
