import { describe, expect, it } from 'vitest'
import {
  depositReconciliationListQuerySchema,
  depositReconciliationSubmitSchema,
} from '../../../app/utils/validators/deposit-reconciliation'

const validItem = { contract_id: '11111111-1111-4111-8111-111111111111', amount: 1_000_000, paid_at: '2026-01-15' }

describe('depositReconciliationListQuerySchema', () => {
  it('accepts an optional building_id', () => {
    expect(depositReconciliationListQuerySchema.safeParse({}).success).toBe(true)
    expect(depositReconciliationListQuerySchema.safeParse({ building_id: '11111111-1111-4111-8111-111111111111' }).success).toBe(true)
  })

  it('rejects a non-uuid building_id', () => {
    expect(depositReconciliationListQuerySchema.safeParse({ building_id: 'not-a-uuid' }).success).toBe(false)
  })
})

describe('depositReconciliationSubmitSchema', () => {
  it('accepts a valid single-item batch', () => {
    const result = depositReconciliationSubmitSchema.safeParse({
      operation_id: '22222222-2222-4222-8222-222222222222',
      items: [validItem],
    })
    expect(result.success).toBe(true)
  })

  it('rejects an empty items list', () => {
    const result = depositReconciliationSubmitSchema.safeParse({
      operation_id: '22222222-2222-4222-8222-222222222222',
      items: [],
    })
    expect(result.success).toBe(false)
  })

  it('rejects more than 200 items', () => {
    const items = Array.from({ length: 201 }, (_, i) => ({
      contract_id: `11111111-1111-4111-8111-${String(i).padStart(12, '0')}`,
      amount: 1_000_000,
      paid_at: '2026-01-15',
    }))
    const result = depositReconciliationSubmitSchema.safeParse({ operation_id: '22222222-2222-4222-8222-222222222222', items })
    expect(result.success).toBe(false)
  })

  it('accepts exactly 200 items', () => {
    const items = Array.from({ length: 200 }, (_, i) => ({
      contract_id: `11111111-1111-4111-8111-${String(i).padStart(12, '0')}`,
      amount: 1_000_000,
      paid_at: '2026-01-15',
    }))
    const result = depositReconciliationSubmitSchema.safeParse({ operation_id: '22222222-2222-4222-8222-222222222222', items })
    expect(result.success).toBe(true)
  })

  it('rejects a duplicate contract_id within the batch', () => {
    const result = depositReconciliationSubmitSchema.safeParse({
      operation_id: '22222222-2222-4222-8222-222222222222',
      items: [validItem, validItem],
    })
    expect(result.success).toBe(false)
  })

  it('rejects a non-integer or non-positive amount', () => {
    expect(depositReconciliationSubmitSchema.safeParse({
      operation_id: '22222222-2222-4222-8222-222222222222',
      items: [{ ...validItem, amount: 1_000_000.5 }],
    }).success).toBe(false)
    expect(depositReconciliationSubmitSchema.safeParse({
      operation_id: '22222222-2222-4222-8222-222222222222',
      items: [{ ...validItem, amount: 0 }],
    }).success).toBe(false)
    expect(depositReconciliationSubmitSchema.safeParse({
      operation_id: '22222222-2222-4222-8222-222222222222',
      items: [{ ...validItem, amount: -1 }],
    }).success).toBe(false)
  })

  it('rejects a paid_at after today in Vietnam time', () => {
    const result = depositReconciliationSubmitSchema.safeParse({
      operation_id: '22222222-2222-4222-8222-222222222222',
      items: [{ ...validItem, paid_at: '2999-01-01' }],
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe('Ngày thu không được sau hôm nay')
  })

  it('rejects a paid_at not in YYYY-MM-DD format', () => {
    expect(depositReconciliationSubmitSchema.safeParse({
      operation_id: '22222222-2222-4222-8222-222222222222',
      items: [{ ...validItem, paid_at: '15/01/2026' }],
    }).success).toBe(false)
    expect(depositReconciliationSubmitSchema.safeParse({
      operation_id: '22222222-2222-4222-8222-222222222222',
      items: [{ ...validItem, paid_at: '2026-1-15' }],
    }).success).toBe(false)
  })

  it('rejects a note longer than 200 characters', () => {
    const result = depositReconciliationSubmitSchema.safeParse({
      operation_id: '22222222-2222-4222-8222-222222222222',
      items: [validItem],
      note: 'a'.repeat(201),
    })
    expect(result.success).toBe(false)
  })

  it('accepts a missing note', () => {
    const result = depositReconciliationSubmitSchema.safeParse({
      operation_id: '22222222-2222-4222-8222-222222222222',
      items: [validItem],
    })
    expect(result.success).toBe(true)
  })
})
