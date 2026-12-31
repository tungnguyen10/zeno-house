import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { describe, expect, it } from 'vitest'
import BuildingDetailHero from '~/components/buildings/BuildingDetailHero.vue'
import type { Building } from '~/types/buildings'
import type { Occupancy } from '~/types/property'
import { propertyFixture } from '../../__fixtures__/property/buildings'

const passthrough = (tag: string) => defineComponent({
  setup(_, { slots, attrs }) { return () => h(tag, attrs, slots.default?.()) },
})

const building = {
  id: 'b-1',
  code: 'vt',
  status: 'active',
  address: '1 Vĩnh Tân',
  description: null,
  totalRooms: 16,
  serviceSummary: { totalCount: 0, activeCount: 0, activeNames: [] },
  isQa: false,
} as unknown as Building

function occupancyOf(rooms: { status: string }[]): Occupancy {
  const count = (s: string) => rooms.filter(r => r.status === s).length
  const total = rooms.length
  const occupied = count('occupied')
  return {
    total,
    occupied,
    available: count('available'),
    maintenance: count('maintenance'),
    other: 0,
    rate: total === 0 ? null : occupied / total,
  }
}

function mountHero(props: Record<string, unknown>, options: { attachTo?: HTMLElement } = {}) {
  return mount(BuildingDetailHero, {
    ...options,
    props: { building, ...props },
    global: {
      stubs: {
        UiSurfacePanel: passthrough('section'),
        UiBadge: passthrough('span'),
        UiStatusBadge: true,
        UiSkeleton: passthrough('div'),
        NuxtLink: passthrough('a'),
        IconMapPin: true,
        IconDoor: true,
        IconUsers: true,
        IconLayers: true,
      },
    },
  })
}

function occupancyCell(wrapper: ReturnType<typeof mountHero>) {
  return wrapper.get('[data-test="hero-occupancy"]')
}

describe('BuildingDetailHero occupancy cell', () => {
  it("legacy: keeps showing 0 like before", () => {
    const cell = occupancyCell(mountHero({}))
    expect(cell.text()).toContain('Đang ở')
    expect(cell.find('dd').text()).toBe('0')
  })

  it('loading: marks the value busy and announces "Đang tải"', () => {
    const dd = occupancyCell(mountHero({ occupancyState: 'loading' })).find('dd')
    expect(dd.attributes('aria-busy')).toBe('true')
    const sr = dd.find('.sr-only')
    expect(sr.exists()).toBe(true)
    expect(sr.text()).toBe('Đang tải')
  })

  it('loading: shows a placeholder and no number', () => {
    const wrapper = mountHero({ occupancyState: 'loading' })
    const cell = occupancyCell(wrapper)
    expect(cell.find('[data-test="hero-occupancy-loading"]').exists()).toBe(true)
    expect(cell.find('dd').text()).not.toMatch(/\d/)
  })

  it('error: shows "—" and "Không tải được", never 0', () => {
    const dd = occupancyCell(mountHero({ occupancyState: 'error', occupancy: null })).find('dd')
    expect(dd.text()).toContain('—')
    expect(dd.text()).toContain('Không tải được')
    expect(dd.text()).not.toMatch(/\d/)
  })

  it('ready without rooms: shows "—" and "Chưa có phòng", never 0', () => {
    const dd = occupancyCell(mountHero({ occupancyState: 'ready', occupancy: null })).find('dd')
    expect(dd.text()).toContain('—')
    expect(dd.text()).toContain('Chưa có phòng')
    expect(dd.text()).not.toMatch(/\d/)
  })

  it('ready with Vĩnh Tân: shows 14/16', () => {
    const occupancy = occupancyOf(propertyFixture.vinhTan.rooms)
    const dd = occupancyCell(mountHero({ occupancyState: 'ready', occupancy })).find('dd')
    expect(dd.text()).toContain('14/16')
  })

  it('hides the decorative dash from screen readers but keeps the reason readable', () => {
    const dd = occupancyCell(mountHero({ occupancyState: 'error', occupancy: null })).find('dd')
    const dash = dd.findAll('span').find(s => s.text() === '—')
    expect(dash?.attributes('aria-hidden')).toBe('true')
    expect(dd.findAll('span').some(s => s.text() === 'Không tải được' && s.attributes('aria-hidden') === undefined)).toBe(true)
  })

  it('error: "Thử lại" emits retry and keeps keyboard focus in the cell while it reloads', async () => {
    const wrapper = mountHero({ occupancyState: 'error' }, { attachTo: document.body })
    const button = occupancyCell(wrapper).get('button')
    expect(button.text()).toBe('Thử lại')
    expect(button.attributes('type')).toBe('button')
    button.element.focus()
    await button.trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)

    await wrapper.setProps({ occupancyState: 'loading' })
    expect(occupancyCell(wrapper).find('button').exists()).toBe(false)
    expect(document.activeElement).toBe(occupancyCell(wrapper).element)
    wrapper.unmount()
  })

  it.each(['legacy', 'loading', 'ready'])('%s: offers no retry', (occupancyState) => {
    expect(occupancyCell(mountHero({ occupancyState, occupancy: null })).find('button').exists()).toBe(false)
  })
})

function roomsCell(wrapper: ReturnType<typeof mountHero>) {
  return wrapper.get('[data-test="hero-rooms"]')
}

describe('BuildingDetailHero rooms cell', () => {
  // 17 rooms in the building record, one archived: the property rule counts 16.
  const withArchived = { ...building, totalRooms: 17 } as Building
  const occupancy: Occupancy = { total: 16, occupied: 14, available: 1, maintenance: 1, other: 0, rate: 14 / 16 }

  it('ready: shows the occupancy total so Phòng and Đang ở agree (archived excluded)', () => {
    const wrapper = mountHero({ building: withArchived, occupancyState: 'ready', occupancy })
    expect(roomsCell(wrapper).find('dd').text()).toBe('16')
    expect(occupancyCell(wrapper).find('dd').text()).toContain('14/16')
  })

  it('legacy: keeps building.totalRooms', () => {
    const wrapper = mountHero({ building: withArchived, occupancy })
    expect(roomsCell(wrapper).find('dd').text()).toBe('17')
  })

  it('ready without rooms or on error: keeps building.totalRooms', () => {
    expect(roomsCell(mountHero({ building: withArchived, occupancyState: 'error' })).find('dd').text()).toBe('17')
    expect(roomsCell(mountHero({ building: withArchived, occupancyState: 'loading' })).find('dd').text()).toBe('17')
  })
})
