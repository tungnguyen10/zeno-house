import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import UiConfirmModal from '~/components/ui/UiConfirmModal.vue'

const stubs = {
  UiModal: { props: ['open', 'title'], template: '<div v-if="open"><slot /><slot name="footer" /></div>' },
  UiButton: { props: ['variant', 'loading'], template: '<button type="button" :data-variant="variant"><slot /></button>' },
}
const base = { open: true, title: 'Xác nhận', message: 'Tiếp tục?' }

describe('UiConfirmModal', () => {
  it('keeps the danger confirm by default', () => {
    const wrapper = mount(UiConfirmModal, { props: base, global: { stubs } })
    expect(wrapper.findAll('button').at(-1)!.attributes('data-variant')).toBe('danger')
  })

  it('uses the primary confirm when asked', () => {
    const wrapper = mount(UiConfirmModal, { props: { ...base, confirmVariant: 'primary' }, global: { stubs } })
    expect(wrapper.findAll('button').at(-1)!.attributes('data-variant')).toBe('primary')
  })
})
