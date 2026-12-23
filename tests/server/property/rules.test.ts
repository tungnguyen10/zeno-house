import { describe, expect, it } from 'vitest'
import { computeOccupancy, sumOccupancy } from '../../../server/domains/property/rules'
import { propertyFixture, withArchived } from '../../__fixtures__/property/buildings'

const { vinhTan, thaoDien, binhThanh } = propertyFixture

describe('computeOccupancy', () => {
  it('counts rooms of one building', () => {
    expect(computeOccupancy(vinhTan.rooms)).toEqual({
      occupancy: { total: 16, occupied: 14, available: 1, maintenance: 1, other: 0, rate: 0.875 },
      warnings: [],
    })
  })

  it('excludes archived rooms entirely', () => {
    expect(computeOccupancy(withArchived(vinhTan.rooms, 2))).toEqual(computeOccupancy(vinhTan.rooms))
  })

  it('returns null rate for no rooms', () => {
    const { occupancy } = computeOccupancy([])
    expect(occupancy.total).toBe(0)
    expect(occupancy.rate).toBeNull()
  })

  it('puts unknown statuses into other with one warning', () => {
    expect(computeOccupancy([{ status: 'occupied' }, { status: 'weird' }])).toEqual({
      occupancy: { total: 2, occupied: 1, available: 0, maintenance: 0, other: 1, rate: 0.5 },
      warnings: [{ code: 'UNKNOWN_ROOM_STATUS', count: 1, statuses: ['weird'] }],
    })
  })

  it('lists distinct unknown statuses sorted, count = rooms', () => {
    const { warnings } = computeOccupancy([{ status: 'b' }, { status: 'a' }, { status: 'b' }])
    expect(warnings).toEqual([{ code: 'UNKNOWN_ROOM_STATUS', count: 3, statuses: ['a', 'b'] }])
  })
})

describe('sumOccupancy', () => {
  it('sums three buildings and recomputes rate', () => {
    const list = [vinhTan, thaoDien, binhThanh].map(b => computeOccupancy(b.rooms).occupancy)
    expect(sumOccupancy(list)).toEqual({
      total: 48, occupied: 42, available: 4, maintenance: 2, other: 0, rate: 0.875,
    })
  })

  it('adds numerators and denominators instead of averaging rates', () => {
    const a = { total: 1, occupied: 1, available: 0, maintenance: 0, other: 0, rate: 1 }
    const b = { total: 3, occupied: 0, available: 3, maintenance: 0, other: 0, rate: 0 }
    expect(sumOccupancy([a, b]).rate).toBe(0.25)
  })

  it('returns null rate for an empty list', () => {
    expect(sumOccupancy([]).rate).toBeNull()
  })
})
