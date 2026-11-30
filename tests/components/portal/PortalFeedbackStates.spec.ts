import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PortalEmptyState from '~/components/portal/PortalEmptyState.vue'
import PortalSkeleton from '~/components/portal/PortalSkeleton.vue'

const emptyStubs = {
  IconAlertCircle: true,
  IconLayers: true,
  PortalButton: { template: '<button><slot /></button>' },
}

describe('portal feedback states', () => {
  it('announces error states and uses the portal danger treatment', () => {
    const wrapper = mount(PortalEmptyState, {
      props: { title: 'Không tải được dữ liệu', tone: 'error' },
      global: { stubs: emptyStubs },
    })
    expect(wrapper.attributes('role')).toBe('alert')
    expect(wrapper.get('[data-icon]').classes()).toEqual(expect.arrayContaining([
      'bg-portal-danger/10',
      'text-portal-danger-ink',
    ]))
  })

  it('keeps normal empty states calm and non-alerting', () => {
    const wrapper = mount(PortalEmptyState, {
      props: { title: 'Chưa có dữ liệu' },
      global: { stubs: emptyStubs },
    })
    expect(wrapper.attributes('role')).toBeUndefined()
    // No generic placeholder icon: only a context icon passed by the page is shown.
    expect(wrapper.find('[data-icon]').exists()).toBe(false)
    expect(wrapper.get('p').classes()).toContain('portal-type-heading')
  })

  it('shows a context icon when the page provides one', () => {
    const wrapper = mount(PortalEmptyState, {
      props: { title: 'Chưa có thông báo' },
      slots: { icon: '<span data-test="bell" />' },
      global: { stubs: emptyStubs },
    })
    expect(wrapper.get('[data-icon]').classes()).toContain('bg-portal-accent-soft')
    expect(wrapper.find('[data-test="bell"]').exists()).toBe(true)
  })

  it.each([
    ['line', 'h-4'],
    ['card', 'h-24'],
    ['statement', 'h-32'],
    ['avatar', 'size-12'],
  ] as const)('provides a %s skeleton shape', (variant, shapeClass) => {
    const wrapper = mount(PortalSkeleton, { props: { variant } })
    expect(wrapper.classes()).toContain(shapeClass)
    // Decorative: the loading region announces once instead of every placeholder.
    expect(wrapper.attributes('aria-hidden')).toBe('true')
    expect(wrapper.attributes('role')).toBeUndefined()
  })
})
