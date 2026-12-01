import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PortalHomeHero from '~/components/portal/PortalHomeHero.vue'

const stubs = {
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconUser: true,
}

function mountHero(fullName: string | null | undefined = 'Diệp Nguyễn Thùy Trang') {
  return mount(PortalHomeHero, { props: { greeting: 'Chào buổi chiều', fullName }, global: { stubs } })
}

describe('PortalHomeHero', () => {
  it('greets on one line and names the tenant in full on the next', () => {
    const wrapper = mountHero()
    expect(wrapper.get('[data-hero-greeting]').text()).toBe('Chào buổi chiều,')
    const name = wrapper.get('[data-hero-name]')
    expect(name.text()).toBe('Diệp Nguyễn Thùy Trang')
    expect(name.classes()).toEqual(expect.arrayContaining(['truncate', 'font-bold']))
  })

  it('falls back to a neutral name when the profile has none', () => {
    expect(mountHero(null).get('[data-hero-name]').text()).toBe('Người thuê')
    expect(mountHero('   ').get('[data-hero-name]').text()).toBe('Người thuê')
  })

  it('links the avatar to the account with an accessible name and a 48px target', () => {
    const avatar = mountHero().get('[data-hero-account]')
    expect(avatar.attributes('href')).toBe('/portal/profile')
    expect(avatar.attributes('aria-label')).toBe('Tài khoản')
    expect(avatar.classes()).toContain('size-12')
  })
})
