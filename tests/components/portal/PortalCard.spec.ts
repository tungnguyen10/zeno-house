import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PortalCard from '~/components/portal/PortalCard.vue'

describe('PortalCard', () => {
  it('uses the shared portal radius, padding, border, and resting elevation', () => {
    const wrapper = mount(PortalCard)
    expect(wrapper.classes()).toEqual(expect.arrayContaining([
      'rounded-2xl',
      'border',
      'border-portal-border',
      'p-4',
      'shadow-[var(--portal-elevation-resting)]',
    ]))
  })

  it('carries no decorative status side-stripe; status lives in the amount and badge (D10)', () => {
    const wrapper = mount(PortalCard, { attrs: { accent: 'overdue' } })
    expect(wrapper.classes().some(name => name.startsWith('border-l-'))).toBe(false)
    expect(Object.keys(PortalCard.props ?? {})).not.toContain('accent')
  })

  it('renders interactive cards as keyboard-focusable buttons with press feedback', () => {
    const wrapper = mount(PortalCard, { props: { interactive: true } })

    expect(wrapper.element.tagName).toBe('BUTTON')
    expect(wrapper.attributes('type')).toBe('button')
    expect(wrapper.classes()).toEqual(expect.arrayContaining([
      'w-full',
      'text-left',
      'active:scale-[0.99]',
      'focus-visible:ring-2',
      'motion-reduce:transition-none',
    ]))
  })

  it('renders navigation cards as real links so they prefetch and open in a new tab', () => {
    const wrapper = mount(PortalCard, {
      props: { to: '/portal/room' },
      global: { stubs: { NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } },
    })

    expect(wrapper.element.tagName).toBe('A')
    expect(wrapper.attributes('href')).toBe('/portal/room')
    expect(wrapper.attributes('type')).toBeUndefined()
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['block', 'focus-visible:ring-2', 'active:scale-[0.99]']))
  })
})
