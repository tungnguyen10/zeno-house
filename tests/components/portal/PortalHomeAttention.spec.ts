import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PortalHomeAttention from '~/components/portal/PortalHomeAttention.vue'

function render(openRequests: number, unread: number) {
  return mount(PortalHomeAttention, {
    props: { openRequests, unread },
    global: {
      stubs: {
        PortalCard: { template: '<div><slot /></div>' },
        NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        IconAlertCircle: true,
        IconBell: true,
        IconChevronRight: true,
      },
    },
  })
}

describe('PortalHomeAttention', () => {
  it('renders nothing when there is nothing to attend to', () => {
    const wrapper = render(0, 0)
    expect(wrapper.text()).toBe('')
    expect(wrapper.find('section').exists()).toBe(false)
  })

  it('shows only the open-request row when there are no unread notifications', () => {
    const wrapper = render(2, 0)
    expect(wrapper.get('h2').text()).toBe('Cần chú ý')
    expect(wrapper.get('a[href="/portal/requests"]').text()).toContain('2 yêu cầu đang xử lý')
    expect(wrapper.find('a[href="/portal/notifications"]').exists()).toBe(false)
  })

  it('shows only the unread row when there are no open requests', () => {
    const wrapper = render(0, 5)
    expect(wrapper.get('a[href="/portal/notifications"]').text()).toContain('5 thông báo chưa đọc')
    expect(wrapper.find('a[href="/portal/requests"]').exists()).toBe(false)
  })

  it('keeps rows at the 44px touch minimum', () => {
    for (const link of render(1, 1).findAll('a')) expect(link.classes()).toContain('min-h-11')
  })
})
