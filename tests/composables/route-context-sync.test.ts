import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref, watch } from 'vue'

const replace = vi.fn()
const route = { query: {} as Record<string, unknown>, hash: '#finance' }

beforeEach(() => {
  vi.resetModules()
  replace.mockReset()
  route.query = { building: 'toa-a', q: 'abc' }
  vi.stubGlobal('watch', watch)
  vi.stubGlobal('useRoute', () => route)
  vi.stubGlobal('useRouter', () => ({ replace }))
})

describe('useRouteContextSync', () => {
  it('writes canonical keys with replace, keeps other keys and the hash, drops legacy aliases', async () => {
    const { useRouteContextSync } = await import('../../app/composables/useRouteContextSync')
    const buildingId = ref<string | null>(null)
    const periodYear = ref(2026)
    const periodMonth = ref(11)
    useRouteContextSync({ buildingId, periodYear, periodMonth })
    buildingId.value = 'b-1'
    await nextTick()
    expect(replace).toHaveBeenCalledWith({
      query: { q: 'abc', building_id: 'b-1', period_year: '2026', period_month: '11' },
      hash: '#finance',
    })
  })

  it('does nothing when the URL already matches', async () => {
    route.query = { building_id: 'b-1', period_year: '2026', period_month: '11' }
    const { useRouteContextSync } = await import('../../app/composables/useRouteContextSync')
    const buildingId = ref<string | null>('b-0')
    useRouteContextSync({ buildingId, periodYear: ref(2026), periodMonth: ref(11) })
    buildingId.value = 'b-1'
    await nextTick()
    expect(replace).not.toHaveBeenCalled()
  })

  it('merges extra page filters', async () => {
    const { useRouteContextSync } = await import('../../app/composables/useRouteContextSync')
    const status = ref<string | undefined>()
    const buildingId = ref<string | null>('b-1')
    useRouteContextSync({ buildingId, extra: () => ({ status: status.value }) })
    status.value = 'issued'
    await nextTick()
    expect(replace.mock.calls.at(-1)?.[0].query).toEqual({ q: 'abc', building_id: 'b-1', status: 'issued' })
  })
})
