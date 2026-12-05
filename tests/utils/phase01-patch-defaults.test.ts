import { describe, expect, it } from 'vitest'
import { buildingCreateSchema, buildingUpdateSchema } from '~/utils/validators/buildings'
import { roomUpdateSchema } from '~/utils/validators/rooms'

describe('Phase 01 sparse PATCH contracts', () => {
  it('keeps create defaults but never changes operating/billing configuration during a building rename', () => {
    expect(buildingCreateSchema.parse({ name: 'Tòa QA', address: 'Địa chỉ QA' })).toMatchObject({ status: 'active', electricity_pricing_type: 'per_kwh', water_pricing_type: 'per_m3', grace_period_days: 0 })
    expect(buildingUpdateSchema.parse({ name: 'Tên mới' })).toEqual({ name: 'Tên mới' })
    expect(buildingUpdateSchema.parse({})).toEqual({})
  })

  it('preserves omitted room status and accepts an explicit requested transition', () => {
    expect(roomUpdateSchema.parse({ room_number: '201' })).toEqual({ room_number: '201' })
    expect(roomUpdateSchema.parse({ status: 'archived' })).toEqual({ status: 'archived' })
  })
})
