import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { hasCapability } from '../../app/utils/constants/permissions'

let buildingsData = ref<{ data: unknown[] } | null>(null)
const refresh = vi.fn()
const role = ref<'admin' | 'owner'>('owner')

beforeEach(() => {
  vi.resetModules()
  role.value = 'owner'
  refresh.mockClear()
  // Fresh ref per test so watchers from earlier composables do not fire.
  buildingsData = ref({ data: [{ id: 'b-1', name: 'A', isQa: false }, { id: 'b-2', name: 'B', isQa: false }] })
})

async function setup(initial: Record<string, unknown>) {
  const vue = await import('vue')
  vi.stubGlobal('ref', vue.ref)
  vi.stubGlobal('computed', vue.computed)
  vi.stubGlobal('watch', vue.watch)
  vi.stubGlobal('useAuthStore', () => ({ can: (capability: string) => hasCapability(role.value, capability) }))
  vi.stubGlobal('useFetch', (url: string) => url === '/api/buildings'
    ? { data: buildingsData }
    : { data: ref(null), status: ref('idle'), error: ref(null), refresh })
  const { useOperationsReport } = await import('../../app/composables/operations-report/useOperationsReport')
  return useOperationsReport(initial)
}

describe('useOperationsReport deep link', () => {
  it('opens the linked building and period', async () => {
    const state = await setup({ buildingId: 'b-2', periodYear: 2026, periodMonth: 3 })
    expect(state.buildingId.value).toBe('b-2')
    expect(state.periodYear.value).toBe(2026)
    expect(state.periodMonth.value).toBe(3)
  })

  it('falls back when the linked building is out of scope', async () => {
    const state = await setup({ buildingId: 'not-mine' })
    expect(state.buildingId.value).toBe('b-1')
  })

  it('keeps the linked building while the buildings list is still loading', async () => {
    buildingsData.value = null
    const state = await setup({ buildingId: 'b-2' })
    expect(state.buildingId.value).toBe('b-2')
    buildingsData.value = { data: [{ id: 'b-1', name: 'A', isQa: false }, { id: 'b-2', name: 'B', isQa: false }] }
    await nextTick()
    expect(state.buildingId.value).toBe('b-2')
  })

  it('falls back once a late list does not contain the linked building', async () => {
    buildingsData.value = null
    const state = await setup({ buildingId: 'not-mine' })
    buildingsData.value = { data: [{ id: 'b-1', name: 'A', isQa: false }] }
    await nextTick()
    expect(state.buildingId.value).toBe('b-1')
  })

  it('never requests a report for a foreign linked building', async () => {
    buildingsData.value = null
    const state = await setup({ buildingId: 'not-mine' })
    expect(refresh).not.toHaveBeenCalled()
    buildingsData.value = { data: [{ id: 'b-1', name: 'A', isQa: false }] }
    await nextTick()
    await nextTick()
    expect(state.buildingId.value).toBe('b-1')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('requests the linked building once the list has validated it', async () => {
    buildingsData.value = null
    await setup({ buildingId: 'b-2' })
    expect(refresh).not.toHaveBeenCalled()
    buildingsData.value = { data: [{ id: 'b-2', name: 'B', isQa: false }] }
    await nextTick()
    await nextTick()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('resolves the building as soon as the list exists, without a watcher flush (SSR)', async () => {
    buildingsData.value = null
    const state = await setup({})
    buildingsData.value = { data: [{ id: 'b-1', name: 'A', isQa: false }] }
    // No nextTick: the server renders before any watcher runs.
    expect(state.buildingId.value).toBe('b-1')
  })

  it('ignores data_scope without reporting.qa-scope', async () => {
    const state = await setup({ dataScope: 'qa' })
    expect(state.dataScope.value).toBe('real')
    role.value = 'admin'
    const admin = await setup({ dataScope: 'all' })
    expect(admin.dataScope.value).toBe('all')
    expect((await setup({ dataScope: 'qa' })).dataScope.value).toBe('qa')
  })
})
