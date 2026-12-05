import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { hasCapability } from '../../app/utils/constants/permissions'

const data = ref<{ data: unknown } | undefined>(undefined)
const refresh = vi.fn()
const fetchMock = vi.fn()
const role = ref<'admin' | 'owner' | 'manager'>('owner')

const context = ref({ buildingId: 'b-1' as string | null, periodYear: 2026, periodMonth: 11 })

beforeEach(async () => {
  vi.resetModules()
  refresh.mockReset().mockResolvedValue(undefined)
  fetchMock.mockReset().mockResolvedValue({ data: { id: 'x' } })
  data.value = undefined
  role.value = 'owner'
  context.value = { buildingId: 'b-1', periodYear: 2026, periodMonth: 11 }
  vi.stubGlobal('useAuthStore', () => ({ can: (capability: string) => hasCapability(role.value, capability) }))
  vi.stubGlobal('useFetch', () => ({ data, status: ref('idle'), error: ref(null), refresh }))
  vi.stubGlobal('apiFetch', fetchMock)
  await nextTick()
  refresh.mockClear()
})

const load = async () => (await import('../../app/composables/operations-report/useProfitSharing')).useProfitSharing(context)

describe('useProfitSharing', () => {
  it('loads for owners and reloads when the period changes', async () => {
    const state = await load()
    expect(state.canRecord.value).toBe(true)
    expect(state.canManage.value).toBe(true)
    expect(state.canLock.value).toBe(false)
    expect(refresh).toHaveBeenCalledTimes(1)
    context.value = { ...context.value, periodMonth: 10 }
    await nextTick()
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('passes the period as query params and skips fetching without a building', async () => {
    let captured: { value: unknown } | undefined
    vi.stubGlobal('useFetch', (_url: string, options: { query: { value: unknown } }) => {
      captured = options.query
      return { data, status: ref('idle'), error: ref(null), refresh }
    })
    const state = await load()
    expect(captured?.value).toEqual({ building_id: 'b-1', period_year: 2026, period_month: 11 })
    refresh.mockClear()
    context.value = { ...context.value, buildingId: null }
    await nextTick()
    expect(refresh).not.toHaveBeenCalled()
    expect(state.view.value).toBeNull()
  })

  it('keeps busy true until overlapping mutations all settle', async () => {
    const state = await load()
    let release: () => void = () => {}
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ data: {} }) }))
    const slow = state.lockAllocation({ building_id: 'b-1', period_year: 2026, period_month: 11 } as never)
    await state.voidDistribution('d-1', { void_reason: 'x' })
    expect(state.busy.value).toBe(true)
    release()
    await slow
    expect(state.busy.value).toBe(false)
  })

  it('never fetches for managers', async () => {
    role.value = 'manager'
    await load()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('posts a distribution with the caller operation id, refreshes and releases busy', async () => {
    const state = await load()
    refresh.mockClear()
    const input = { building_id: 'b-1', period_year: 2026, period_month: 11, shareholder_id: 's-1', operation_id: 'op-1', amount: 1000, paid_date: '2026-12-05' }
    const pending = state.recordDistribution(input)
    expect(state.busy.value).toBe(true)
    await pending
    expect(fetchMock).toHaveBeenCalledWith('/api/profit-sharing/distributions', { method: 'POST', body: input })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(state.busy.value).toBe(false)
  })

  it('releases busy and rethrows when a mutation fails', async () => {
    const state = await load()
    fetchMock.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 409 }))
    await expect(state.voidDistribution('d-1', { void_reason: 'Nhập nhầm' })).rejects.toMatchObject({ statusCode: 409 })
    expect(state.busy.value).toBe(false)
  })
})
