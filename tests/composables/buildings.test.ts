import { vi, describe, it, expect, beforeEach } from 'vitest'
import { nextTick, ref } from 'vue'

// $fetch is auto-imported in Nuxt; tests stub it as a global
const fetchMock = vi.hoisted(() => vi.fn())
const clearNuxtDataMock = vi.hoisted(() => vi.fn())
vi.stubGlobal('$fetch', fetchMock)
vi.stubGlobal('clearNuxtData', clearNuxtDataMock)
vi.stubGlobal('navigateTo', vi.fn(async () => {}))
vi.stubGlobal('useAuthStore', () => ({ user: { sub: 'creator' }, canManage: true }))

interface FormShape {
  name: string
  address: string
  description: string
}

beforeEach(() => {
  vi.clearAllMocks()
  if (typeof window !== 'undefined') {
    window.localStorage.clear()
    window.sessionStorage.clear()
  }
})

describe('useBuildingForm — dirty + draft persistence', () => {
  it('isDirty stays false when nothing changes', async () => {
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const formData = ref<FormShape>({ name: 'Toa A', address: '123', description: '' })
    const initial = { ...formData.value }
    const { isDirty } = useBuildingForm<FormShape>({
      draftKey: { mode: 'create' },
      formData,
      initialSnapshot: initial,
    })
    expect(isDirty.value).toBe(false)
  })

  it('isDirty becomes true when a field changes', async () => {
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const formData = ref<FormShape>({ name: 'Toa A', address: '123', description: '' })
    const initial = { ...formData.value }
    const { isDirty } = useBuildingForm<FormShape>({
      draftKey: { mode: 'create' },
      formData,
      initialSnapshot: initial,
    })

    formData.value = { ...formData.value, name: 'Toa B' }
    expect(isDirty.value).toBe(true)
  })

  it('autosaves draft to localStorage after debounce', async () => {
    vi.useFakeTimers()
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const formData = ref<FormShape>({ name: 'Toa A', address: '123', description: '' })
    const initial = { ...formData.value }
    useBuildingForm<FormShape>({
      draftKey: { mode: 'create' },
      formData,
      initialSnapshot: initial,
    })

    formData.value = { ...formData.value, name: 'Toa B' }
    await nextTick()
    vi.advanceTimersByTime(600)
    await nextTick()

    const stored = window.localStorage.getItem('building-form:create')
    expect(stored).not.toBeNull()
    expect(JSON.parse(stored!)).toMatchObject({ name: 'Toa B' })
    vi.useRealTimers()
  })

  it('restoreDraft loads previously saved draft into formData', async () => {
    window.localStorage.setItem(
      'building-form:edit:b-1',
      JSON.stringify({ name: 'Bản nháp', address: '999', description: 'note' }),
    )
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const formData = ref<FormShape>({ name: '', address: '', description: '' })
    const { hasDraft, restoreDraft } = useBuildingForm<FormShape>({
      draftKey: { mode: 'edit', id: 'b-1' },
      formData,
      initialSnapshot: { name: '', address: '', description: '' },
    })

    expect(hasDraft.value).toBe(true)
    const draft = restoreDraft()
    expect(draft).toMatchObject({ name: 'Bản nháp' })
    expect(formData.value.name).toBe('Bản nháp')
  })

  it('clearDraft removes the localStorage entry', async () => {
    window.localStorage.setItem('building-form:create', JSON.stringify({ name: 'x', address: 'y', description: '' }))
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const formData = ref<FormShape>({ name: '', address: '', description: '' })
    const { hasDraft, clearDraft } = useBuildingForm<FormShape>({
      draftKey: { mode: 'create' },
      formData,
      initialSnapshot: { name: '', address: '', description: '' },
    })

    expect(hasDraft.value).toBe(true)
    clearDraft()
    expect(window.localStorage.getItem('building-form:create')).toBeNull()
    expect(hasDraft.value).toBe(false)
  })

  it('clears draft after successful submitCreate', async () => {
    window.localStorage.setItem('building-form:create', JSON.stringify({ name: 'x', address: 'y', description: '' }))
    fetchMock.mockResolvedValue({ data: { id: 'new-1' } })

    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const { submitCreate } = useBuildingForm({ draftKey: { mode: 'create' } })

    await submitCreate({
      name: 'Toà mới',
      address: '123 Le Loi',
      status: 'active',
      electricity_pricing_type: 'per_kwh',
      water_pricing_type: 'per_m3',
      grace_period_days: 0,
    })

    expect(window.localStorage.getItem('building-form:create')).toBeNull()
  })
})

describe('useBuildingForm.submitCreate (atomic)', () => {
  const body = {
    name: 'Tòa mới', address: '123 Lê Lợi', status: 'active' as const,
    electricity_pricing_type: 'per_kwh' as const, water_pricing_type: 'per_m3' as const, grace_period_days: 0,
    rooms: [{ room_number: 'P101', floor: 1, monthly_rent: 1, area: null }],
  }

  it('sends one request with rooms and a uuid request_id', async () => {
    fetchMock.mockResolvedValue({ data: { id: 'b-1' }, meta: { room_count: 1 } })
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const { submitCreate } = useBuildingForm({ draftKey: { mode: 'create' } })

    await submitCreate(body)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, opts] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/buildings')
    expect(opts.body.rooms).toHaveLength(1)
    expect(opts.body.request_id).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('reuses the same request_id after reload', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ data: { id: 'b-1' } })
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const { submitCreate } = useBuildingForm({ draftKey: { mode: 'create' } })

    await submitCreate(body)
    await useBuildingForm({ draftKey: { mode: 'create' } }).submitCreate(body)

    expect(fetchMock.mock.calls[0]![1].body.request_id).toBe(fetchMock.mock.calls[1]![1].body.request_id)
  })

  it('reports an unknown outcome for a lost response', async () => {
    fetchMock.mockRejectedValue(new Error('network'))
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const { submitCreate, apiError } = useBuildingForm({ draftKey: { mode: 'create' } })

    await submitCreate(body)
    expect(apiError.value).toContain('Chưa xác nhận được kết quả')
  })

  it('does not post changed setup after a lost response', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network'))
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    await useBuildingForm().submitCreate(body)

    const recovered = useBuildingForm()
    await recovered.submitCreate({ ...body, address: '456 Lê Lợi' })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(recovered.apiError.value).toContain('nội dung ban đầu')
  })

  it('exposes duplicate room numbers from a 409', async () => {
    fetchMock.mockRejectedValue({
      statusCode: 409,
      data: { error: { code: 'CONFLICT', message: 'Các mã phòng đã tồn tại: P101', details: { reason: 'ROOM_BATCH_DUPLICATE', duplicate_room_numbers: ['P101'] } } },
    })
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const { submitCreate, duplicateRoomNumbers, apiError } = useBuildingForm({ draftKey: { mode: 'create' } })

    await submitCreate(body)
    expect(duplicateRoomNumbers.value).toEqual(['P101'])
    expect(apiError.value).toBe('Các mã phòng đã tồn tại: P101')
  })
})

describe('useBuildingForm.submitUpdate', () => {
  const update = { name: 'Tòa A cập nhật' }

  it('navigates to the building page by default', async () => {
    fetchMock.mockResolvedValue({ data: { id: 'b-1', slug: 'toa-a', code: 'toaa' } })
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const { submitUpdate } = useBuildingForm({ draftKey: { mode: 'edit', id: 'b-1' } })

    await submitUpdate('b-1', update)

    expect(clearNuxtDataMock).toHaveBeenCalled()
    expect((globalThis as { navigateTo: ReturnType<typeof vi.fn> }).navigateTo).toHaveBeenCalled()
  })

  it('calls onUpdated instead of navigating and keeps cached page data', async () => {
    const saved = { id: 'b-1', slug: 'toa-a', code: 'toaa' }
    fetchMock.mockResolvedValue({ data: saved })
    const onUpdated = vi.fn()
    window.localStorage.setItem('building-form:edit:b-1', JSON.stringify({ name: 'nháp' }))
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const { submitUpdate } = useBuildingForm({ draftKey: { mode: 'edit', id: 'b-1' }, onUpdated })

    await submitUpdate('b-1', update)

    expect(onUpdated).toHaveBeenCalledWith(saved)
    expect(clearNuxtDataMock).not.toHaveBeenCalled()
    expect((globalThis as { navigateTo: ReturnType<typeof vi.fn> }).navigateTo).not.toHaveBeenCalled()
    expect(window.localStorage.getItem('building-form:edit:b-1')).toBeNull()
  })

  it('does not call onUpdated when the request fails', async () => {
    fetchMock.mockRejectedValue(new Error('network'))
    const onUpdated = vi.fn()
    const { useBuildingForm } = await import('../../app/composables/buildings/useBuildingForm')
    const { submitUpdate, apiError } = useBuildingForm({ draftKey: { mode: 'edit', id: 'b-1' }, onUpdated })

    await submitUpdate('b-1', update)

    expect(onUpdated).not.toHaveBeenCalled()
    expect(apiError.value).toBeTruthy()
  })
})

describe('useBuildingBulkActions', () => {
  it('runAction returns shape and keeps selection until caller clears', async () => {
    fetchMock.mockResolvedValue({
      data: { succeeded: ['a'], failed: [{ id: 'b', reason: 'has_rooms' }] },
    })
    const { useBuildingBulkActions } = await import('../../app/composables/buildings/useBuildingBulkActions')
    const { selectedIds, selectAll, runAction } = useBuildingBulkActions()

    selectAll(['a', 'b'])
    const result = await runAction('delete')
    expect(result.succeeded).toEqual(['a'])
    expect(result.failed).toEqual([{ id: 'b', reason: 'has_rooms' }])
    expect(selectedIds.value).toEqual(['a', 'b'])
    expect(fetchMock).toHaveBeenCalledWith('/api/buildings/bulk', expect.objectContaining({
      method: 'POST',
      body: { action: 'delete', ids: ['a', 'b'] },
    }))
  })

  it('runAction short-circuits when nothing is selected', async () => {
    const { useBuildingBulkActions } = await import('../../app/composables/buildings/useBuildingBulkActions')
    const { runAction } = useBuildingBulkActions()
    const result = await runAction('archive')
    expect(result).toEqual({ succeeded: [], failed: [] })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('useBuildingList helpers', () => {
  it('invalidateBuildingListCache clears building list async data key', async () => {
    const { invalidateBuildingListCache, BUILDING_LIST_ASYNC_KEY } = await import('../../app/composables/buildings/useBuildingList')

    invalidateBuildingListCache()

    expect(clearNuxtDataMock).toHaveBeenCalledWith(BUILDING_LIST_ASYNC_KEY)
  })
})
