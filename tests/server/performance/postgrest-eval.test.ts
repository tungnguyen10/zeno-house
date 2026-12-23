import { describe, expect, it } from 'vitest'
import { applyPostgrestOps } from './postgrest-eval'

const rows = [
  { id: 1, status: 'issued', building_id: 'a', balance_amount: 5 },
  { id: 2, status: 'partial', building_id: 'a', balance_amount: 0 },
  { id: 3, status: 'partial', building_id: 'b', balance_amount: 7 },
  { id: 4, status: 'paid', building_id: 'a', balance_amount: 0 },
]

describe('applyPostgrestOps', () => {
  it('combines or(in) with eq', () => {
    const out = applyPostgrestOps(rows, [
      { method: 'or', args: ['status.in.(issued,partial)'] },
      { method: 'eq', args: ['building_id', 'a'] },
    ])
    expect(out.map(r => r.id)).toEqual([1, 2])
  })
  it('evaluates and() branches', () => {
    const out = applyPostgrestOps(rows, [{ method: 'or', args: ['and(status.in.(issued,partial),balance_amount.gt.0)'] }])
    expect(out.map(r => r.id)).toEqual([1, 3])
  })
  it('throws on an unsupported operator', () => {
    expect(() => applyPostgrestOps(rows, [{ method: 'or', args: ['status.ilike.%x%'] }])).toThrow()
  })
})
