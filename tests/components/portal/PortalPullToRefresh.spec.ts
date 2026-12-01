import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import PortalPullToRefresh from '~/components/portal/PortalPullToRefresh.vue'

function touch(clientY: number) {
  return { touches: [{ clientY }] }
}

async function pull(wrapper: ReturnType<typeof mount>) {
  await wrapper.trigger('touchstart', touch(0))
  await wrapper.trigger('touchmove', touch(220))
  await wrapper.trigger('touchend')
  await flushPromises()
}

describe('PortalPullToRefresh', () => {
  it('confirms a completed refresh to sighted and screen-reader users', async () => {
    const onRefresh = vi.fn().mockResolvedValue(true)
    const wrapper = mount(PortalPullToRefresh, { props: { onRefresh }, global: { stubs: { IconRefresh: true } } })
    await pull(wrapper)
    expect(onRefresh).toHaveBeenCalledOnce()
    expect(wrapper.get('[data-refresh-status]').text()).toBe('Đã cập nhật')
  })

  it('reports a failed refresh instead of claiming success', async () => {
    const onRefresh = vi.fn().mockRejectedValue(new Error('offline'))
    const wrapper = mount(PortalPullToRefresh, { props: { onRefresh }, global: { stubs: { IconRefresh: true } } })
    await pull(wrapper)
    expect(wrapper.get('[data-refresh-status]').text()).toBe('Chưa cập nhật được. Kéo xuống để thử lại.')
  })

  it('reports failure when the refresh settles without succeeding, as Nuxt refreshes never reject', async () => {
    const onRefresh = vi.fn().mockResolvedValue(false)
    const wrapper = mount(PortalPullToRefresh, { props: { onRefresh }, global: { stubs: { IconRefresh: true } } })
    await pull(wrapper)
    expect(wrapper.get('[data-refresh-status]').text()).toBe('Chưa cập nhật được. Kéo xuống để thử lại.')
  })
})
