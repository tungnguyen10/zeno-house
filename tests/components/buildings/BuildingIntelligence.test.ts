import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { describe, expect, it } from 'vitest'
import BuildingIntelligence from '~/components/buildings/BuildingIntelligence.vue'
import BuildingFloorMap from '~/components/buildings/BuildingFloorMap.vue'
import BillingReceivableLedger from '~/components/billing/BillingReceivableLedger.vue'
import BillingReceivableItem from '~/components/billing/BillingReceivableItem.vue'
import type { Room } from '~/types/rooms'
import { propertyFixture } from '../../__fixtures__/property/buildings'
import { biReceivablesOverview } from '../../helpers/receivables-overview'

const pass = (tag: string) => defineComponent({
  inheritAttrs: false,
  setup(_, { slots, attrs }) { return () => h(tag, attrs, slots.default?.()) },
})
const building = propertyFixture.vinhTan
// Four rooms per floor: 101-104, 201-204, ...
const rooms = building.rooms.map((r, i) => ({
  ...r, buildingId: building.id, code: r.id, floor: Math.floor(i / 4) + 1, roomNumber: r.room_number,
})) as unknown as Room[]

function overview() {
  const all = biReceivablesOverview()
  return {
    ...all,
    buildings: all.buildings.filter(b => b.buildingId === building.id),
    items: all.items.filter(i => i.building.id === building.id),
  }
}

function mountView(props: Record<string, unknown> = {}, attachTo?: HTMLElement) {
  return mount(BuildingIntelligence, {
    attachTo,
    props: {
      building: { id: building.id, slug: 'vinh-tan' },
      occupancy: { total: 16, occupied: 14, available: 1, maintenance: 1, other: 0, rate: 0.875 },
      occupancyState: 'ready', rooms, roomsState: 'ready', overview: overview(), receivablesState: 'ready', ...props,
    } as never,
    global: {
      components: { BuildingFloorMap, BillingReceivableLedger, BillingReceivableItem },
      stubs: {
        UiSurfacePanel: pass('section'), UiSkeleton: pass('i'), IconChevronRight: true,
        UiEmptyState: { props: ['title'], template: '<div>{{ title }}<slot name="action" /></div>' },
        NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
      },
    },
  })
}
const flat = (text: string) => text.replace(/[\s\u00A0]+/g, ' ').trim()
const metric = (wrapper: ReturnType<typeof mountView>, key: string) => flat(wrapper.get(`[data-metric="${key}"]`).text())

describe('BuildingIntelligence', () => {
  it('shows the five figures', () => {
    const wrapper = mountView()
    expect(metric(wrapper, 'occupancy')).toBe('Lấp đầy87,5%14/16 phòng đang thuê')
    expect(metric(wrapper, 'available')).toBe('Trống1Phòng 115')
    expect(metric(wrapper, 'maintenance')).toBe('Bảo trì1Phòng 116')
    expect(metric(wrapper, 'receivable')).toBe('Còn phải thu6.200.000 ₫2 hóa đơn chưa trả đủ')
    expect(metric(wrapper, 'overdue')).toBe('Trong đó quá hạn3.200.000 ₫1 hóa đơn')
  })

  it('groups rooms by floor, top floor first, and marks the overdue room with its period', () => {
    const wrapper = mountView()
    expect(wrapper.findAll('[data-floor]').map(f => f.attributes('data-floor'))).toEqual(['4', '3', '2', '1'])
    expect(flat(wrapper.get('[data-floor="1"]').text())).toContain('101Quá hạn kỳ 10/2026')
    expect(wrapper.findAll('[data-floor] li')).toHaveLength(16)
    // A not-overdue invoice (room 102) does not mark its room.
    expect(flat(wrapper.get('[data-floor="1"]').text())).toContain('102Đang thuê')
  })

  it('keeps the status of an empty room that still owes money', () => {
    const vacant = rooms.map(r => (r.roomNumber === '101' ? { ...r, status: 'available' } : r))
    expect(mountView({ rooms: vacant }).text()).toContain('Trống, quá hạn kỳ 10/2026')
  })

  it('isolates failures: each block retries on its own', async () => {
    const wrapper = mountView({ occupancyState: 'error', occupancy: null, roomsState: 'error', rooms: [], receivablesState: 'error', overview: null })
    expect(metric(wrapper, 'occupancy')).toContain('—Không tải được')
    expect(metric(wrapper, 'receivable')).toContain('—Không tải được')
    expect(wrapper.text()).not.toContain('0 ₫')
    for (const button of wrapper.findAll('button')) await button.trigger('click')
    expect(wrapper.emitted('retryOccupancy')).toHaveLength(1)
    expect(wrapper.emitted('retryRooms')).toHaveLength(1)
    expect(wrapper.emitted('retryReceivables')).toHaveLength(2)
  })

  it('keeps keyboard focus in the block after "Thử lại", when the button is replaced by a skeleton', async () => {
    const wrapper = mountView({ occupancyState: 'error', occupancy: null, roomsState: 'error', rooms: [], receivablesState: 'error', overview: null }, document.body)
    const blocks = wrapper.findAll('button').map((button) => {
      button.element.focus()
      button.element.click()
      return document.activeElement
    })
    expect(blocks.map(el => el?.getAttribute('data-metric') ?? el?.getAttribute('aria-labelledby')))
      .toEqual(['occupancy', 'receivable', 'building-floors-title', 'building-work-title'])
    blocks.forEach(el => (el as HTMLElement).focus())
    await wrapper.setProps({ occupancyState: 'loading', roomsState: 'loading', receivablesState: 'loading' } as never)
    expect(wrapper.findAll('button')).toHaveLength(0)
    expect(document.activeElement).toBe(blocks.at(-1))
    wrapper.unmount()
  })

  it('has no finance block without permission', () => {
    const wrapper = mountView({ receivablesState: 'off', overview: null })
    expect(wrapper.findAll('[data-metric]')).toHaveLength(3)
    expect(wrapper.text()).not.toContain('Công nợ')
  })

  it('offers to add rooms to an empty building', () => {
    const wrapper = mountView({ occupancy: null, rooms: [], canAddRooms: true })
    expect(metric(wrapper, 'occupancy')).toBe('Lấp đầy—Chưa có phòng')
    expect(wrapper.text()).toContain('Thêm phòng')
  })
})
