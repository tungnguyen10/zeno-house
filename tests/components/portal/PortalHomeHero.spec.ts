import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PortalHomeHero from '~/components/portal/PortalHomeHero.vue'

const stubs = {
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconSun: true,
  IconMoon: true,
  IconBuilding: true,
  IconChevronRight: true,
}

const today = { weekday: 'Thứ Ba', day: 1, month: 12, year: 2026, iso: '2026-12-01', label: 'Thứ Ba, ngày 1 tháng 12 năm 2026' }
const room = { roomNumber: 'P001', buildingName: 'Zeno House Đào Duy Anh', assignmentRole: 'primary' as const, primaryTenantName: null, endDate: '2027-11-30', status: 'active' as const }
type Room = typeof room | (Omit<typeof room, 'assignmentRole' | 'primaryTenantName'> & { assignmentRole: 'roommate'; primaryTenantName: string | null })

function mountHero(fullName: string | null | undefined = 'Diệp Nguyễn Thùy Trang', daypart: 'morning' | 'day' | 'evening' = 'day', contract: Room | null = room) {
  return mount(PortalHomeHero, { props: { greeting: 'Chào buổi chiều', fullName, today, daypart, contract }, global: { stubs } })
}

describe('PortalHomeHero', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T03:00:00Z'))
  })
  afterEach(() => { vi.useRealTimers() })

  it('reads as date, then greeting with the accented given name, then one residence link', () => {
    const wrapper = mountHero()
    const date = wrapper.get('[data-hero-date]')
    expect(date.element.tagName).toBe('TIME')
    expect(date.attributes('datetime')).toBe('2026-12-01')
    expect(date.text()).toBe('Thứ Ba, ngày 1 tháng 12 năm 2026')
    expect(wrapper.get('[data-hero-greeting]').element.parentElement!.textContent).toBe('Chào buổi chiều, Trang')
    expect(wrapper.get('[data-hero-name]').classes()).toContain('text-portal-accent')
    const link = wrapper.get('[data-portal-identity]')
    expect(link.attributes('href')).toBe('/portal/room')
    expect(link.get('[data-room-code]').text()).toBe('P001')
    expect(link.get('[data-building-name]').text()).toBe('Zeno House Đào Duy Anh')
    expect(link.classes()).toContain('min-h-11')
    // Vietnamese diacritics stay legible: no all-caps treatment.
    expect(wrapper.html()).not.toContain('uppercase')
  })

  it('shows a plain line without active housing', () => {
    const note = mountHero(undefined, 'day', null).get('[data-portal-identity]')
    expect(note.element.tagName).toBe('P')
    expect(note.text()).toBe('Chưa có nơi ở đang hoạt động.')
  })

  it('names the contract holder for a roommate, inside the link for assistive tech', () => {
    const wrapper = mountHero(undefined, 'day', { ...room, assignmentRole: 'roommate', primaryTenantName: 'Nguyễn Văn A' })
    expect(wrapper.get('[data-portal-identity]').text()).toContain('Người ở cùng · hợp đồng của Nguyễn Văn A')
  })

  it('flags a contract ending within the renewal window only', () => {
    expect(mountHero().find('[data-hero-contract-end]').exists()).toBe(false)
    const ending = mountHero(undefined, 'day', { ...room, endDate: '2026-12-21' })
    expect(ending.get('[data-hero-contract-end]').text()).toBe('Hợp đồng còn 20 ngày')
  })

  it('marks the time of day with a sun or a moon', () => {
    expect(mountHero(undefined, 'day').find('icon-sun-stub').exists()).toBe(true)
    expect(mountHero(undefined, 'evening').find('icon-moon-stub').exists()).toBe(true)
    expect(mountHero(undefined, 'evening').find('icon-sun-stub').exists()).toBe(false)
  })

  it('falls back to a neutral address when the profile has no name', () => {
    expect(mountHero(null).get('[data-hero-name]').text()).toBe('bạn')
    expect(mountHero('   ').get('[data-hero-name]').text()).toBe('bạn')
  })

  it('adds no account avatar or extra heading, since the tab bar and header own those', () => {
    const wrapper = mountHero()
    expect(wrapper.find('[data-hero-account]').exists()).toBe(false)
    expect(wrapper.find('h1').exists()).toBe(false)
  })
})
