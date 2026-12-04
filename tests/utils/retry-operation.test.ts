import { describe, expect, it } from 'vitest'
import { createRetryOperation } from '~/utils/retry-operation'

describe('createRetryOperation', () => {
  it('keeps one id for the same intent until it settles', () => {
    const op = createRetryOperation()
    const first = op.idFor('pay:invoice-1:500000')
    expect(op.idFor('pay:invoice-1:500000')).toBe(first)
    op.settle()
    expect(op.idFor('pay:invoice-1:500000')).not.toBe(first)
  })

  it('starts a new id when the intent changes', () => {
    const op = createRetryOperation()
    const first = op.idFor('a')
    const second = op.idFor('b')
    expect(second).not.toBe(first)
    expect(second).toMatch(/^[0-9a-f-]{36}$/)
  })
})
