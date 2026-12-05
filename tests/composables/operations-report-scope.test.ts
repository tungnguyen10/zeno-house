import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { hasCapability } from '../../app/utils/constants/permissions'

const buildingsData = ref<{ data: unknown[] } | null>(null)
const reportData = ref<{ data: unknown } | null>(null)
const reportStatus = ref('idle')
const refresh = vi.fn()
const role = ref<'admin' | 'owner' | 'manager'>('admin')

beforeEach(() => {
  vi.resetModules()
  refresh.mockReset()
  role.value = 'admin'
  reportData.value = null
  reportStatus.value = 'idle'
})

describe('useOperationsReport empty data scope', () => {
  async function setup() {
    const vue = await import('vue')
    vi.stubGlobal('ref', vue.ref)
    vi.stubGlobal('computed', vue.computed)
    vi.stubGlobal('watch', vue.watch)
    vi.stubGlobal('useAuthStore', () => ({ can: (capability: string) => hasCapability(role.value, capability) }))
    vi.stubGlobal('useFetch', (url: string) => url === '/api/buildings'
      ? { data: buildingsData }
      : { data: reportData, status: reportStatus, error: ref(null), refresh })
    const { useOperationsReport } = await import('../../app/composables/operations-report/useOperationsReport')
    return useOperationsReport()
  }

  it('is not loading and has no report when the scope has no buildings', async () => {
    buildingsData.value = { data: [{ id: 'qa-1', name: 'QA', isQa: true }] }
    const state = await setup()
    expect(state.scopedBuildings.value).toEqual([])
    expect(state.buildingId.value).toBeNull()
    expect(state.isLoading.value).toBe(false)
    expect(state.report.value).toBeNull()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('clears the previous report when switching to an empty scope', async () => {
    buildingsData.value = { data: [{ id: 'real-1', name: 'Real', isQa: false }] }
    const state = await setup()
    expect(state.buildingId.value).toBe('real-1')
    reportData.value = { data: { id: 'report' } }
    expect(state.report.value).not.toBeNull()
    state.dataScope.value = 'qa'
    await nextTick()
    expect(state.buildingId.value).toBeNull()
    expect(state.report.value).toBeNull()
  })

  it.each([
    ['admin', true],
    ['owner', false],
    ['manager', false],
  ] as const)('offers the scope filter to %s only when allowed: %s', async (userRole, expected) => {
    role.value = userRole
    buildingsData.value = { data: [{ id: 'real-1', name: 'Real', isQa: false }, { id: 'qa-1', name: 'QA', isQa: true }] }
    const state = await setup()
    expect(state.hasQaBuildings.value).toBe(expected)
  })

  it('hides the scope filter from an admin when no QA building is visible', async () => {
    buildingsData.value = { data: [{ id: 'real-1', name: 'Real', isQa: false }] }
    const state = await setup()
    expect(state.hasQaBuildings.value).toBe(false)
  })
})
