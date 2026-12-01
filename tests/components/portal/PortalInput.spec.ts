import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PortalInput from '~/components/portal/PortalInput.vue'

describe('PortalInput', () => {
  it('draws its boundary with the control border token and keeps error and focus states', async () => {
    const wrapper = mount(PortalInput, { props: { modelValue: '', label: 'Ghi chú' } })
    expect(wrapper.get('input').classes()).toContain('border-portal-border-control')
    expect(wrapper.get('input').classes()).not.toContain('border-portal-border')
    expect(wrapper.get('input').classes()).toContain('focus-visible:ring-portal-accent')

    await wrapper.setProps({ error: 'Bắt buộc.' })
    expect(wrapper.get('input').classes()).toContain('border-portal-danger')
    expect(wrapper.get('input').classes()).not.toContain('border-portal-border-control')
  })

  it('connects invalid feedback to its text control', () => {
    const wrapper = mount(PortalInput, {
      props: {
        modelValue: '',
        label: 'Số điện thoại',
        error: 'Số điện thoại không hợp lệ.',
      },
    })

    const input = wrapper.find('input')
    const feedback = wrapper.find('[data-feedback]')

    // Errors are reached through focus + aria-describedby; several simultaneous alerts would talk over each other.
    expect(feedback.attributes('role')).toBeUndefined()
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(input.attributes('aria-describedby')).toBe(feedback.attributes('id'))
    expect(feedback.text()).toBe('Số điện thoại không hợp lệ.')
  })

  it('marks required fields visibly without changing the accessible name', () => {
    const wrapper = mount(PortalInput, {
      props: { modelValue: '', label: 'Số điện thoại', required: true },
    })

    expect(wrapper.get('label').text()).toContain('*')
    expect(wrapper.get('[data-required-marker]').attributes('aria-hidden')).toBe('true')
    expect(wrapper.get('input').attributes('required')).toBeDefined()
  })

  it('emits the changed value and exposes disabled state', async () => {
    const wrapper = mount(PortalInput, {
      props: { modelValue: '', label: 'Ghi chú', disabled: true },
    })

    expect(wrapper.attributes('data-disabled')).toBeDefined()
    expect(wrapper.find('input').attributes('disabled')).toBeDefined()

    await wrapper.setProps({ disabled: false })
    await wrapper.find('input').setValue('Đã cập nhật')

    expect(wrapper.emitted('update:modelValue')).toEqual([['Đã cập nhật']])
  })

  it('renders a textarea with the same accessible feedback contract', () => {
    const wrapper = mount(PortalInput, {
      props: {
        modelValue: '',
        label: 'Ghi chú',
        textarea: true,
        hint: 'Tối đa 500 ký tự.',
      },
    })

    expect(wrapper.find('textarea').exists()).toBe(true)
    expect(wrapper.find('textarea').attributes('aria-describedby')).toBe(wrapper.find('p').attributes('id'))
  })

  it('reserves feedback space and forwards blur from the control', async () => {
    const wrapper = mount(PortalInput, {
      props: { modelValue: '', label: 'Họ và tên' },
    })

    const feedback = wrapper.get('[data-feedback]')
    expect(feedback.classes()).toContain('min-h-[1rem]')
    expect(feedback.attributes('aria-hidden')).toBe('true')

    await wrapper.get('input').trigger('blur')

    expect(wrapper.emitted('blur')).toHaveLength(1)
  })

  it('reveals a password without changing its model value', async () => {
    const wrapper = mount(PortalInput, {
      props: {
        modelValue: 'mat-khau-bi-mat',
        label: 'Mật khẩu',
        type: 'password',
        revealable: true,
      },
      global: {
        stubs: {
          IconEye: true,
          IconEyeOff: true,
        },
      },
    })

    expect(wrapper.get('input').attributes('type')).toBe('password')
    const toggle = wrapper.get('button[aria-label="Hiện mật khẩu"]')
    expect(toggle.classes()).toContain('size-11')

    await toggle.trigger('click')

    expect(wrapper.get('input').attributes('type')).toBe('text')
    expect(wrapper.get('button').attributes('aria-label')).toBe('Ẩn mật khẩu')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})
