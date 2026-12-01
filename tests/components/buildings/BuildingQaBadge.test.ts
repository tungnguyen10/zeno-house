import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { describe, expect, it } from 'vitest'
import BuildingDetailHero from '~/components/buildings/BuildingDetailHero.vue'

const UiBadge = defineComponent({ setup(_, { slots, attrs }) { return () => h('span', { 'data-badge': '', ...attrs }, slots.default?.()) } })

function mountHero(isQa: boolean) {
  return mount(BuildingDetailHero, {
    props: {
      building: { id: 'b-1', code: 'qa1a2b', status: 'active', address: '1 Lê Lợi', description: null, totalRooms: 1, serviceSummary: { totalCount: 0, activeCount: 0, activeNames: [] }, isQa } as never,
    },
    global: { components: { UiBadge }, stubs: { UiSurfacePanel: { template: '<section><slot /></section>' }, UiStatusBadge: true, IconMapPin: true, IconDoor: true, IconUsers: true, IconSparkles: true } },
  })
}

describe('QA badge', () => {
  it('marks a QA building in the building hero only', () => {
    expect(mountHero(true).find('[data-test="building-qa-badge"]').text()).toBe('QA')
    expect(mountHero(false).find('[data-test="building-qa-badge"]').exists()).toBe(false)
  })
})
