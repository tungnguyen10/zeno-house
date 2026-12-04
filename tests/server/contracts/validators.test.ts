import { describe, it, expect } from 'vitest'
import { contractCreateSchema, contractListQuerySchema, contractUpdateSchema } from '../../../app/utils/validators/contracts'
import { contractRenewSchema } from '../../../app/utils/validators/contract-renewals'

describe('contract list sorting', () => {
  it('defaults to location ascending and keeps date sorts descending', () => {
    expect(contractListQuerySchema.parse({})).toMatchObject({ sort: 'location', order: 'asc' })
    expect(contractListQuerySchema.parse({ sort: 'created_at' })).toMatchObject({ sort: 'created_at', order: 'desc' })
    expect(contractListQuerySchema.parse({ sort: 'location', order: 'desc' }))
      .toMatchObject({ sort: 'location', order: 'desc' })
  })
})

describe('contractCreateSchema — handover readings', () => {
  const base = {
    request_id: '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b8e0000',
    room_id: '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b8e1111',
    tenant_id: '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b8e2222',
    building_id: '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b8e3333',
    start_date: '2026-06-01',
    end_date: '2027-06-01',
    monthly_rent: 3_000_000,
    deposit: 0,
    occupant_count: 1,
    discount_amount: 0,
    surcharge_amount: 0,
    status: 'active' as const,
  }

  it('accepts a full payload with handover readings', () => {
    const result = contractCreateSchema.safeParse({
      ...base,
      handover_electricity_reading: 1250,
      handover_water_reading: 80,
      handover_reading_date: '2026-06-01',
    })
    expect(result.success).toBe(true)
  })

  it('rejects when handover_electricity_reading is missing', () => {
    const result = contractCreateSchema.safeParse({
      ...base,
      handover_water_reading: 80,
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.flatten().fieldErrors.handover_electricity_reading).toBeDefined()
    }
  })

  it('rejects negative handover values', () => {
    const result = contractCreateSchema.safeParse({
      ...base,
      handover_electricity_reading: -5,
      handover_water_reading: 80,
    })
    expect(result.success).toBe(false)
  })

  it('allows handover_reading_date to be omitted', () => {
    const result = contractCreateSchema.safeParse({
      ...base,
      handover_electricity_reading: 0,
      handover_water_reading: 0,
    })
    expect(result.success).toBe(true)
  })
})

describe('contract due-day boundary', () => {
  const validContract = {
    request_id: '00000000-0000-4000-8000-000000000009',
    room_id: '00000000-0000-4000-8000-000000000001',
    tenant_id: '00000000-0000-4000-8000-000000000002',
    start_date: '2026-08-01',
    end_date: '2027-07-31',
    monthly_rent: 3_000_000,
    handover_electricity_reading: 10,
    handover_water_reading: 20,
  }

  it('accepts payment_due_day and exposes it in parsed input', () => {
    const result = contractCreateSchema.parse({ ...validContract, payment_due_day: 5 })
    expect(result.payment_due_day).toBe(5)
  })

  it('rejects the legacy payment_day field', () => {
    expect(contractCreateSchema.safeParse({ ...validContract, payment_day: 5 }).success).toBe(false)
  })
})

describe('contractUpdateSchema strips handover fields', () => {
  it('does not surface handover fields after parsing', () => {
    const result = contractUpdateSchema.safeParse({
      notes: 'change',
      handover_electricity_reading: 999,
      handover_water_reading: 999,
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).not.toHaveProperty('handover_electricity_reading')
      expect(result.data).not.toHaveProperty('handover_water_reading')
    }
  })
})

describe('contractRenewSchema strips handover fields', () => {
  it('renewal mode=extend ignores handover fields', () => {
    const result = contractRenewSchema.safeParse({
      mode: 'extend',
      new_end_date: '2027-06-01',
      handover_electricity_reading: 999,
      handover_water_reading: 999,
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).not.toHaveProperty('handover_electricity_reading')
      expect(result.data).not.toHaveProperty('handover_water_reading')
    }
  })
})

describe('renewal operation ID', () => {
  it.each(['extend', 'new_contract'])('preserves a valid UUID in %s', (mode) => {
    const operation_id = crypto.randomUUID()
    expect(contractRenewSchema.parse({ mode, new_end_date: '2027-01-01', new_monthly_rent: 100, operation_id })).toHaveProperty('operation_id', operation_id)
  })
  it.each(['extend', 'new_contract'])('rejects an invalid UUID in %s', (mode) => {
    expect(contractRenewSchema.safeParse({ mode, new_end_date: '2027-01-01', new_monthly_rent: 100, operation_id: 'invalid' }).success).toBe(false)
  })
})

describe('contractCreateSchema — deposit_received', () => {
  const base = {
    request_id: '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b8e0000',
    room_id: '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b8e1111',
    tenant_id: '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b8e2222',
    start_date: '2026-06-01',
    end_date: '2027-06-01',
    monthly_rent: 3_000_000,
    deposit: 3_000_000,
    handover_electricity_reading: 1,
    handover_water_reading: 1,
  }

  it('stays optional for old clients', () => {
    const result = contractCreateSchema.safeParse(base)
    expect(result.success).toBe(true)
    expect(result.data).not.toHaveProperty('deposit_received')
  })

  it.each([0, 1_000_000, 3_000_000])('accepts %s', (deposit_received) => {
    expect(contractCreateSchema.safeParse({ ...base, deposit_received }).success).toBe(true)
  })

  it.each([-1, 1.5])('rejects %s', (deposit_received) => {
    expect(contractCreateSchema.safeParse({ ...base, deposit_received }).success).toBe(false)
  })

  it('rejects more than the deposit with the field message', () => {
    const result = contractCreateSchema.safeParse({ ...base, deposit_received: 3_000_001 })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]).toMatchObject({ path: ['deposit_received'], message: 'Số đã thu không được lớn hơn tiền đặt cọc' })
  })
})
