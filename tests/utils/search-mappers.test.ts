import { describe, expect, it } from 'vitest'
import { buildingSearchItem, contractSearchItem, invoiceSearchItem, roomSearchItem } from '../../app/utils/mappers/search'
import { searchMorePath } from '../../app/utils/routes/context'

describe('search mappers', () => {
  it('labels QA buildings and links by slug', () => {
    expect(buildingSearchItem({ id: 'b-1', slug: 'toa-qa', name: 'Tòa B', address: '', is_qa: true }))
      .toEqual({ type: 'building', id: 'b-1', title: 'Tòa B · QA', subtitle: null, href: '/dashboard/buildings/toa-qa' })
  })

  it('describes rooms, contracts and invoices', () => {
    expect(roomSearchItem({ id: 'r-1', code: 'toa-a101', room_number: '101', floor: 1, building_id: 'b-1', building_name: 'Tòa A' }))
      .toEqual({ type: 'room', id: 'r-1', title: 'Phòng 101', subtitle: 'Tòa A · Tầng 1', href: '/dashboard/rooms/toa-a101' })
    expect(contractSearchItem({ id: 'c-1', contract_code: 'hd-zh-2026-0001', tenant_name: 'Khách Giả Lập', room_number: '101', building_name: 'Tòa A' }))
      .toEqual({ type: 'contract', id: 'c-1', title: 'hd-zh-2026-0001', subtitle: 'Khách Giả Lập · Phòng 101 · Tòa A', href: '/dashboard/contracts/hd-zh-2026-0001' })
    expect(invoiceSearchItem({ id: 'i-1', invoice_code: 'hd-zh-2026-11-0001', period_year: 2026, period_month: 11, room_number: '101', tenant_name: 'Khách Giả Lập' }))
      .toEqual({ type: 'invoice', id: 'i-1', title: 'hd-zh-2026-11-0001', subtitle: 'Tháng 11/2026 · Phòng 101 · Khách Giả Lập', href: '/dashboard/billing/invoices/hd-zh-2026-11-0001' })
  })

  it('links "see all" to the filtered list, except invoices', () => {
    expect(searchMorePath('room', 'a 1')).toBe('/dashboard/rooms?q=a+1')
    expect(searchMorePath('invoice', 'x')).toBeNull()
  })
})
