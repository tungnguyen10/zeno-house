import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PortalHomeRoomCard from '~/components/portal/PortalHomeRoomCard.vue'

const stubs = {
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconBuilding: true,
  IconChevronRight: true,
  IconDocumentText: true,
}

const room = {
  roomNumber: 'P001',
  buildingName: 'Zeno House Đào Duy Anh',
  assignmentRole: 'primary' as const,
  primaryTenantName: null,
  contractCode: 'HĐ-2026-0028',
  endDate: '2027-02-28',
  status: 'active' as const,
}

function mountCard(contract: Record<string, unknown> | null = room) {
  return mount(PortalHomeRoomCard, { props: { contract: contract as typeof room | null }, global: { stubs } })
}

describe('PortalHomeRoomCard', () => {
  it('links the whole card to Nơi ở with the room, building and role', () => {
    const link = mountCard().get('[data-portal-identity]')
    expect(link.element.tagName).toBe('A')
    expect(link.attributes('href')).toBe('/portal/room')
    expect(link.get('[data-room-code]').text()).toBe('P001')
    expect(link.text()).toContain('Phòng P001')
    expect(link.get('[data-building-name]').text()).toBe('Zeno House Đào Duy Anh')
    expect(link.text()).toContain('Người thuê chính')
  })

  it('shows the active status and the contract term from real contract data', () => {
    const wrapper = mountCard()
    expect(wrapper.get('[data-room-status]').text()).toBe('Đang thuê')
    expect(wrapper.get('[data-room-contract]').text()).toBe('Hợp đồng đến 28/2/2027')
  })

  it('omits the status pill for a contract that is not active', () => {
    expect(mountCard({ ...room, status: 'expired' }).find('[data-room-status]').exists()).toBe(false)
  })

  it('labels a roommate and names the contract holder without implying ownership', () => {
    const link = mountCard({ ...room, assignmentRole: 'roommate', primaryTenantName: 'Nguyễn Văn A' }).get('[data-portal-identity]')
    expect(link.text()).toContain('Người ở cùng · hợp đồng của Nguyễn Văn A')
    expect(link.text()).not.toContain('Người thuê chính')
  })

  it('labels a roommate plainly when the contract holder is unknown', () => {
    const link = mountCard({ ...room, assignmentRole: 'roommate' }).get('[data-portal-identity]')
    expect(link.text()).toContain('Người ở cùng')
    expect(link.text()).not.toContain('hợp đồng của')
  })

  it('shows a dashed, non-interactive empty card when there is no active housing', () => {
    const wrapper = mountCard(null)
    const note = wrapper.get('[data-portal-identity]')
    expect(note.element.tagName).toBe('P')
    expect(note.text()).toBe('Chưa có nơi ở đang hoạt động.')
    expect(wrapper.get('[data-empty-tag]').classes()).toContain('border-dashed')
    expect(wrapper.find('a').exists()).toBe(false)
  })
})
