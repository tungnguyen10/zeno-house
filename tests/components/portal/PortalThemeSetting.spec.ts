import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import PortalThemeSetting from '~/components/portal/PortalThemeSetting.vue'

const preference = ref<'system' | 'light' | 'dark'>('system')
const setPreference = vi.fn((next: 'system' | 'light' | 'dark') => { preference.value = next })
vi.stubGlobal('usePortalTheme', () => ({ preference, setPreference }))

describe('PortalThemeSetting (D9)', () => {
  it('offers the three appearance choices as one labelled radio group', () => {
    const wrapper = mount(PortalThemeSetting)

    expect(wrapper.get('fieldset legend').text()).toBe('Giao diện')
    const radios = wrapper.findAll('input[type="radio"]')
    expect(radios.map(radio => radio.attributes('value'))).toEqual(['system', 'light', 'dark'])
    expect(wrapper.text()).toContain('Theo hệ thống')
    expect(wrapper.text()).toContain('Sáng')
    expect(wrapper.text()).toContain('Tối')
    expect(new Set(radios.map(radio => radio.attributes('name'))).size).toBe(1)
  })

  it('checks the stored preference and applies a new choice immediately', async () => {
    preference.value = 'system'
    const wrapper = mount(PortalThemeSetting)
    expect((wrapper.get('input[value="system"]').element as HTMLInputElement).checked).toBe(true)

    await wrapper.get('input[value="dark"]').setValue(true)

    expect(setPreference).toHaveBeenCalledWith('dark')
    expect((wrapper.get('input[value="dark"]').element as HTMLInputElement).checked).toBe(true)
  })

  it('gives each choice a 44 px target and a visible keyboard focus ring', () => {
    const wrapper = mount(PortalThemeSetting)
    for (const label of wrapper.findAll('label')) {
      expect(label.classes()).toEqual(expect.arrayContaining(['min-h-11', 'has-[:focus-visible]:ring-2']))
    }
  })
})
