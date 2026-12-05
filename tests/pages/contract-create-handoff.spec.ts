import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, nextTick, reactive, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ContractCreatePage from '~/pages/dashboard/contracts/create.vue'

const A = { id: 'b7aa3684-2e59-4d70-84c5-2c91b319823a', buildingId: 'building-a', roomNumber: 'A1', monthlyRent: 1000, status: 'available' }
const B = { id: 'b7aa3684-2e59-4d70-84c5-2c91b319823b', buildingId: 'building-a', roomNumber: 'A2', monthlyRent: 2000, status: 'available' }
const C = { id: 'b7aa3684-2e59-4d70-84c5-2c91b319823c', buildingId: 'building-c', roomNumber: 'C1', monthlyRent: 3000, status: 'available' }
const service = (id: string) => ({ isActive: true, catalogId: id, catalog: { name: id }, defaultAmount: 10 })
const item = (name: string) => ({ name, quantity: 1, condition: 'good', unitValue: null, note: null })
const readings = (roomId: string, readingValue: number, readingDate = '2025-01-01') => ({
  data: { electricity: { roomId, readingValue, readingDate }, water: null },
})

const inputStub = defineComponent({
  props: ['modelValue', 'label', 'type', 'hint', 'error'],
  emits: ['update:modelValue'],
  template: '<div><input :aria-label="label" :title="hint" :type="type ?? \'text\'" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" /><small v-if="error" data-test="field-error">{{ error }}</small></div>',
})

const editorStub = (name: string) => defineComponent({
  name,
  props: ['modelValue'],
  emits: ['update:modelValue'],
  template: '<div />',
})

const servicesEditor = editorStub('ContractServicesEditor')
const inventoryEditor = editorStub('InventoryItemsEditor')

const fetchApi = vi.fn()
const saveDraft = vi.fn()
const restoreDraft = vi.fn()
const clearDraft = vi.fn()
const draftSaving = ref(false)
const draftLastSavedAt = ref<string | null>(null)
const draftSaveError = ref<string | null>(null)
const submitCreate = vi.fn()
const useRequestIdMock = vi.fn()
const fetchRooms = vi.fn()
const auth = reactive({ user: { sub: 'user-a' }, can: () => false })
let query: Record<string, string>
const draftInventory = [{ name: 'Bàn riêng', quantity: 1, condition: 'good', unit_value: null, note: null }]
const draftService = { catalog_id: 'service-a', amount: 90, quantity: 1, is_enabled: false }

beforeEach(() => {
  query = {}
  auth.user = { sub: 'user-a' }
  restoreDraft.mockReset().mockResolvedValue(null)
  saveDraft.mockReset()
  clearDraft.mockReset().mockResolvedValue(undefined)
  draftSaving.value = false
  draftLastSavedAt.value = null
  draftSaveError.value = null
  submitCreate.mockReset().mockResolvedValue(null)
  useRequestIdMock.mockReset()
  fetchRooms.mockReset().mockReturnValue({ data: ref({ data: [A, B, C] }), status: ref('success') })
  fetchApi.mockReset().mockImplementation((url: string, options?: { query?: { room_id?: string } }) => {
    if (url.endsWith('/contract-profile')) return Promise.resolve({ data: { defaultTermMonths: 6, defaultDepositMonths: 2 } })
    if (url.includes('/api/building-services')) return Promise.resolve({ data: [service(url.endsWith('building-a') ? 'service-a' : 'service-c')] })
    if (url.startsWith('/api/rooms/') && !url.endsWith('/inventory')) return Promise.resolve({ data: [A, B, C].find(room => url.endsWith(room.id)) })
    if (url.endsWith('/inventory')) return Promise.resolve({ data: [item(url.split('/')[3]!)] })
    if (url === '/api/meter-readings/latest') return Promise.resolve(readings(options?.query?.room_id ?? '', options?.query?.room_id === A.id ? 12 : 23))
    return Promise.reject(new Error(url))
  })
  vi.stubGlobal('definePageMeta', vi.fn())
  vi.stubGlobal('useRoute', () => ({ query }))
  vi.stubGlobal('useAuthStore', () => auth)
  vi.stubGlobal('apiFetch', fetchApi)
  vi.stubGlobal('useLazyFetch', fetchRooms)
  vi.stubGlobal('useContractForm', () => ({
    errors: ref({}), apiError: ref(null), isLoading: ref(false), submitCreate,
    requestId: ref('11111111-1111-4111-8111-111111111111'), useRequestId: useRequestIdMock,
  }))
  vi.stubGlobal('useContractCreateDraft', () => ({
    restore: restoreDraft, schedule: saveDraft, clear: clearDraft,
    saving: draftSaving, lastSavedAt: draftLastSavedAt, saveError: draftSaveError,
  }))
})

function mountPage() {
  return mount(ContractCreatePage, {
    global: {
      stubs: {
        UiCombobox: defineComponent({
          props: ['options', 'modelValue'],
          emits: ['search', 'update:modelValue'],
          template: `<div><button v-for="room in options" :key="room.id" :data-room="room.id" @click="$emit('update:modelValue', room)" />
            <button data-room="clear" @click="$emit('update:modelValue', null)" /></div>`,
        }),
        UiInput: inputStub,
        UiTextarea: inputStub,
        UiDatePicker: inputStub,
        UiPageHeader: true,
        UiAlert: defineComponent({ props: ['severity'], template: '<div role="alert" :data-severity="severity"><slot /></div>' }),
        UiButton: defineComponent({
          props: ['disabled', 'type'],
          template: `<button :disabled="disabled" :type="type ?? 'button'"><slot /></button>`,
        }),
        ContractOccupantForm: true,
        TenantPicker: true,
        ContractVehiclesEditor: true,
        ContractServicesEditor: servicesEditor,
        InventoryItemsEditor: inventoryEditor,
        NuxtLink: true,
      },
    },
  })
}

type Page = ReturnType<typeof mountPage>
const input = (wrapper: Page, label: string) => wrapper.get<HTMLInputElement>(`input[aria-label="${label}"]`)
const value = (wrapper: Page, label: string) => input(wrapper, label).element.value
const pick = (wrapper: Page, id: string) => wrapper.get(`button[data-room="${id}"]`).trigger('click')
const services = (wrapper: Page) => wrapper.findComponent(servicesEditor)
const inventory = (wrapper: Page) => wrapper.findComponent(inventoryEditor)
const create = (wrapper: Page) => wrapper.findAll('button').find(button => button.text() === 'Tạo hợp đồng')!.trigger('click')
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

describe('Create contract room handoff', () => {
  it('uses the supported available-room filter and replaces room-scoped data inside one building', async () => {
    const wrapper = mountPage()
    await flushPromises()
    expect(fetchRooms.mock.calls[0]![1].query.value).toMatchObject({ status: 'available' })
    await pick(wrapper, A.id)
    await flushPromises()
    expect(input(wrapper, 'Chỉ số điện').attributes('title')).toContain('12 kWh')
    await input(wrapper, 'Giá thuê (đ)').setValue('1900')
    services(wrapper).vm.$emit('update:modelValue', [{ name: 'old service', ...draftService }])
    inventory(wrapper).vm.$emit('update:modelValue', draftInventory)

    await pick(wrapper, B.id)
    await flushPromises()

    expect(value(wrapper, 'Giá thuê (đ)')).toBe('2000')
    expect(value(wrapper, 'Tiền cọc (đ)')).toBe('4000')
    expect(input(wrapper, 'Chỉ số điện').attributes('title')).toContain('23 kWh')
    expect(services(wrapper).props('modelValue')).toMatchObject([{ catalog_id: 'service-a', amount: 10, is_enabled: true }])
    expect(inventory(wrapper).props('modelValue')).toMatchObject([{ name: B.id }])
    wrapper.unmount()
  })

  it('clears populated dependencies immediately on room-to-empty and ignores pending responses from earlier rooms', async () => {
    const waiting = deferred<{ data: ReturnType<typeof item>[] }>()
    const original = fetchApi.getMockImplementation()!
    fetchApi.mockImplementation((url: string, options) => url === `/api/rooms/${B.id}/inventory` ? waiting.promise : original(url, options))
    const wrapper = mountPage()
    await flushPromises()
    await pick(wrapper, A.id)
    await flushPromises()
    expect(inventory(wrapper).props('modelValue')).toMatchObject([{ name: A.id }])
    await pick(wrapper, B.id)
    await pick(wrapper, 'clear')
    waiting.resolve({ data: [item('Late B')] })
    await flushPromises()

    expect(value(wrapper, 'Giá thuê (đ)')).toBe('')
    expect(value(wrapper, 'Ngày kết thúc')).toBe('')
    expect(value(wrapper, 'Chỉ số điện')).toBe('')
    expect(services(wrapper).props('modelValue')).toEqual([])
    expect(inventory(wrapper).props('modelValue')).toEqual([])
    wrapper.unmount()
  })

  it('keeps a newer building when a prior building response arrives late and uses blank fallbacks after failures', async () => {
    const waiting = deferred<{ data: ReturnType<typeof service>[] }>()
    const original = fetchApi.getMockImplementation()!
    fetchApi.mockImplementation((url: string, options) => {
      if (url.includes('building_id=building-a')) return waiting.promise
      if (url === '/api/buildings/building-c/contract-profile' || url === `/api/rooms/${C.id}/inventory`) return Promise.reject(new Error('offline'))
      return original(url, options)
    })
    const wrapper = mountPage()
    await flushPromises()
    await pick(wrapper, A.id)
    await pick(wrapper, C.id)
    await flushPromises()
    waiting.resolve({ data: [service('Late A')] })
    await flushPromises()

    expect(value(wrapper, 'Giá thuê (đ)')).toBe('3000')
    expect(value(wrapper, 'Ngày kết thúc')).toBe('')
    expect(value(wrapper, 'Tiền cọc (đ)')).toBe('')
    expect(input(wrapper, 'Chỉ số điện').attributes('title')).toContain('23 kWh')
    expect(services(wrapper).props('modelValue')).toMatchObject([{ name: 'service-c' }])
    expect(inventory(wrapper).props('modelValue')).toEqual([])
    wrapper.unmount()
  })

  it('uses the full handover day, discards an earlier request and preserves manual readings including a deliberate blank', async () => {
    const earlier = deferred<ReturnType<typeof readings>>()
    const original = fetchApi.getMockImplementation()!
    fetchApi.mockImplementation((url: string, options) => {
      if (url !== '/api/meter-readings/latest') return original(url, options)
      if (options.query.before_date === '2026-06-03') return earlier.promise
      if (options.query.before_date === '2026-06-02') {
        return Promise.resolve({ data: { ...readings(A.id, 45, '2026-06-01').data, water: { roomId: A.id, readingValue: 99, readingDate: '2026-06-02' } } })
      }
      return Promise.resolve(readings(A.id, 12))
    })
    const wrapper = mountPage()
    await flushPromises()
    await pick(wrapper, A.id)
    await flushPromises()
    await input(wrapper, 'Ngày đọc').setValue('2026-06-02')
    await input(wrapper, 'Ngày đọc').setValue('2026-06-01')
    await flushPromises()
    earlier.resolve(readings(A.id, 80, '2026-06-02'))
    await flushPromises()

    expect(fetchApi).toHaveBeenCalledWith('/api/meter-readings/latest', { query: { room_id: A.id, before_date: '2026-06-02' } })
    expect(input(wrapper, 'Chỉ số điện').attributes('title')).toContain('45 kWh')
    expect(value(wrapper, 'Chỉ số điện')).toBe('')
    await create(wrapper)
    expect(submitCreate).toHaveBeenLastCalledWith(expect.objectContaining({
      handover_electricity_reading: undefined, handover_water_reading: undefined,
    }))
    await wrapper.get('[data-test="use-handover-electricity"]').trigger('click')
    expect(value(wrapper, 'Chỉ số điện')).toBe('45')
    await create(wrapper)
    expect(submitCreate).toHaveBeenLastCalledWith(expect.objectContaining({
      handover_electricity_reading: 45, handover_reading_date: '2026-06-01',
    }))
    expect(value(wrapper, 'Chỉ số nước')).toBe('')
    await input(wrapper, 'Chỉ số điện').setValue('')
    await input(wrapper, 'Chỉ số nước').setValue('33')
    await input(wrapper, 'Ngày đọc').setValue('2026-06-03')
    await flushPromises()
    expect(value(wrapper, 'Chỉ số điện')).toBe('')
    expect(value(wrapper, 'Chỉ số nước')).toBe('33')
    wrapper.unmount()
  })

  it('restores saved terms, readings, service choices and an intentionally empty inventory for the same room', async () => {
    query.room_id = A.id
    restoreDraft.mockResolvedValue({
      room_id: A.id, start_date: '2026-06-01', monthly_rent: 1700,
      handover_electricity_reading: 8, handover_reading_date: '2026-06-01', inventory: [],
      services: [draftService],
    })
    const wrapper = mountPage()
    await flushPromises()
    expect(value(wrapper, 'Giá thuê (đ)')).toBe('1700')
    expect(value(wrapper, 'Chỉ số điện')).toBe('8')
    expect(inventory(wrapper).props('modelValue')).toEqual([])
    expect(services(wrapper).props('modelValue')).toMatchObject([{ catalog_id: 'service-a', amount: 90, is_enabled: false }])
    await input(wrapper, 'Chỉ số điện').setValue('9')
    expect(saveDraft).toHaveBeenLastCalledWith(expect.objectContaining({
      room_id: A.id, handover_electricity_reading: '9', handover_reading_date: '2026-06-01', inventory: [],
      services: [expect.objectContaining(draftService)],
    }))
    wrapper.unmount()
  })

  it('reuses the request id saved in the draft after a reload', async () => {
    restoreDraft.mockResolvedValue({ request_id: '22222222-2222-4222-8222-222222222222' })
    const wrapper = mountPage()
    await flushPromises()
    expect(useRequestIdMock).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222')
    wrapper.unmount()
  })

  it('submits the deposit received for each choice and hides the control without a deposit', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await pick(wrapper, A.id)
    await flushPromises()
    const radio = (label: string) => wrapper.findAll('label').find(l => l.text() === label)!.get('input')
    expect(wrapper.find('[data-test="deposit-received"]').exists()).toBe(true)
    await input(wrapper, 'Tiền cọc (đ)').setValue('2000')
    await create(wrapper)
    expect(submitCreate).toHaveBeenLastCalledWith(expect.objectContaining({ deposit: 2000, deposit_received: 2000 }))
    await input(wrapper, 'Tiền cọc (đ)').setValue('3000')
    await create(wrapper)
    expect(submitCreate).toHaveBeenLastCalledWith(expect.objectContaining({ deposit_received: 3000 }))
    await radio('Chưa thu').setValue(true)
    await create(wrapper)
    expect(submitCreate).toHaveBeenLastCalledWith(expect.objectContaining({ deposit_received: 0 }))
    await radio('Một phần').setValue(true)
    submitCreate.mockClear()
    await create(wrapper)
    expect(submitCreate).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Nhập số đã thu lớn hơn 0')
    await input(wrapper, 'Số đã thu').setValue('3000')
    await create(wrapper)
    expect(submitCreate).not.toHaveBeenCalled()
    await input(wrapper, 'Số đã thu').setValue('1000')
    await create(wrapper)
    expect(submitCreate).toHaveBeenLastCalledWith(expect.objectContaining({ deposit_received: 1000 }))
    expect(saveDraft).toHaveBeenLastCalledWith(expect.objectContaining({ deposit_received_mode: 'partial', deposit_received_amount: '1000' }))
    await input(wrapper, 'Tiền cọc (đ)').setValue('0')
    expect(wrapper.find('[data-test="deposit-received"]').exists()).toBe(false)
    await create(wrapper)
    expect(submitCreate).toHaveBeenLastCalledWith(expect.objectContaining({ deposit: 0, deposit_received: 0 }))
    wrapper.unmount()
  })

  it('restores the saved deposit received choice and amount', async () => {
    query.room_id = A.id
    restoreDraft.mockResolvedValue({ room_id: A.id, start_date: '2026-06-01', deposit: 5000, deposit_received_mode: 'partial', deposit_received_amount: '1200' })
    const wrapper = mountPage()
    await flushPromises()
    expect(value(wrapper, 'Số đã thu')).toBe('1200')
    expect(wrapper.findAll('label').find(l => l.text() === 'Một phần')!.get('input').element.checked).toBe(true)
    wrapper.unmount()
  })

  it('autosaves the current request id with the draft', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await pick(wrapper, A.id)
    await flushPromises()
    await input(wrapper, 'Giá thuê (đ)').setValue('1900')
    expect(saveDraft).toHaveBeenLastCalledWith(expect.objectContaining({ request_id: '11111111-1111-4111-8111-111111111111' }))
    wrapper.unmount()
  })

  it('shows the autosave error message in the status line', async () => {
    const wrapper = mountPage()
    await flushPromises()
    draftSaveError.value = 'Chưa lưu được bản nháp. Hệ thống sẽ thử lại khi bạn tiếp tục chỉnh sửa.'
    await nextTick()
    expect(wrapper.get('[role="status"]').text()).toBe('Chưa lưu được bản nháp. Hệ thống sẽ thử lại khi bạn tiếp tục chỉnh sửa.')
    wrapper.unmount()
  })

  it('ignores a saved draft for a different linked room', async () => {
    query.room_id = B.id
    restoreDraft.mockResolvedValue({ room_id: A.id, monthly_rent: 1700, handover_electricity_reading: 80, inventory: draftInventory })
    const wrapper = mountPage()
    await flushPromises()
    expect(value(wrapper, 'Giá thuê (đ)')).toBe('2000')
    expect(input(wrapper, 'Chỉ số điện').attributes('title')).toContain('23 kWh')
    expect(inventory(wrapper).props('modelValue')).toMatchObject([{ name: B.id }])
    wrapper.unmount()
  })

  it('keeps a skipped draft on the server instead of overwriting it with edits', async () => {
    query.room_id = B.id
    restoreDraft.mockResolvedValue({ room_id: A.id, monthly_rent: 1700, handover_electricity_reading: 80, inventory: draftInventory })
    const wrapper = mountPage()
    await flushPromises()
    await input(wrapper, 'Giá thuê (đ)').setValue('2100')
    await flushPromises()
    expect(saveDraft).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('restores the new account before autosave and rejects the old account response', async () => {
    const waiting = deferred<{ room_id: string; monthly_rent: number }>()
    const otherAccount = deferred<{ room_id: string; monthly_rent: number }>()
    restoreDraft.mockReturnValueOnce(waiting.promise).mockReturnValueOnce(otherAccount.promise)
    const wrapper = mountPage()
    auth.user = { sub: 'user-b' }
    await nextTick()
    expect(wrapper.find('input[aria-label="Giá thuê (đ)"]').exists()).toBe(false)
    expect(saveDraft).not.toHaveBeenCalled()
    otherAccount.resolve({ room_id: C.id, monthly_rent: 3100 })
    await flushPromises()
    waiting.resolve({ room_id: A.id, monthly_rent: 1700 })
    await flushPromises()
    expect(restoreDraft).toHaveBeenCalledTimes(2)
    expect(value(wrapper, 'Giá thuê (đ)')).toBe('3100')
    expect(inventory(wrapper).props('modelValue')).toMatchObject([{ name: C.id }])
    await input(wrapper, 'Giá thuê (đ)').setValue('3200')
    expect(saveDraft).toHaveBeenLastCalledWith(expect.objectContaining({ room_id: C.id, monthly_rent: '3200' }))
    wrapper.unmount()
  })

  it('protects the draft after restore fails and can retry under the current account', async () => {
    restoreDraft.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ room_id: C.id, monthly_rent: 3100 })
    const wrapper = mountPage()
    await flushPromises()
    expect(wrapper.find('input[aria-label="Giá thuê (đ)"]').exists()).toBe(false)
    expect(saveDraft).not.toHaveBeenCalled()
    await wrapper.get('[data-test="retry-contract-draft"]').trigger('click')
    await flushPromises()
    expect(value(wrapper, 'Giá thuê (đ)')).toBe('3100')
    wrapper.unmount()
  })

  it('keeps restored service edits while the catalog is pending or offline and submits them after retry', async () => {
    let rejectCatalog!: (reason: Error) => void
    const delayedCatalog = new Promise<never>((_resolve, reject) => { rejectCatalog = reject })
    const original = fetchApi.getMockImplementation()!
    let calls = 0
    fetchApi.mockImplementation((url: string, options) => {
      if (url.includes('/api/building-services') && calls++ === 0) return delayedCatalog
      return original(url, options)
    })
    restoreDraft.mockResolvedValue({ room_id: A.id, services: [draftService] })
    const wrapper = mountPage()
    await flushPromises()
    await create(wrapper)
    expect(submitCreate).not.toHaveBeenCalled()
    rejectCatalog(new Error('offline'))
    await flushPromises()
    await create(wrapper)
    expect(submitCreate).not.toHaveBeenCalled()
    await wrapper.get('[data-test="retry-contract-services"]').trigger('click')
    await flushPromises()
    await create(wrapper)
    expect(submitCreate).toHaveBeenCalledWith(expect.objectContaining({
      services: [expect.objectContaining(draftService)],
    }))
    wrapper.unmount()
  })

  it('does not discard a saved override when its service is no longer active', async () => {
    const original = fetchApi.getMockImplementation()!
    fetchApi.mockImplementation((url: string, options) => url.includes('/api/building-services')
      ? Promise.resolve({ data: [{ ...service('service-a'), isActive: false }] })
      : original(url, options))
    restoreDraft.mockResolvedValue({ room_id: A.id, services: [draftService] })
    const wrapper = mountPage()
    await flushPromises()
    await create(wrapper)
    expect(submitCreate).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Bỏ chỉnh sửa và dùng mặc định')!.trigger('click')
    await flushPromises()
    await create(wrapper)
    expect(submitCreate).toHaveBeenCalledWith(expect.objectContaining({ services: undefined }))
    wrapper.unmount()
  })

  it('shows a committed contract and clears the draft even when browser storage is disabled', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await pick(wrapper, A.id)
    await flushPromises()
    submitCreate.mockResolvedValueOnce({ contract: { id: 'created', contractCode: 'HĐ-01' } })
    const clearing = deferred<undefined>()
    clearDraft.mockReturnValueOnce(clearing.promise)
    const storage = vi.spyOn(window.localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('storage blocked') })
    try {
      await create(wrapper)
      await flushPromises()
      expect(clearDraft).toHaveBeenCalledOnce()
      expect(wrapper.text()).toContain('Đã tạo hợp đồng HĐ-01')
      clearing.resolve(undefined)
    }
    finally { storage.mockRestore() }
    wrapper.unmount()
  })

  it('gives the form a fresh request id on an account switch, and lets the restored id win', async () => {
    const FRESH = '33333333-3333-4333-8333-333333333333'
    const SAVED = '44444444-4444-4444-8444-444444444444'
    const uuid = vi.spyOn(crypto, 'randomUUID').mockReturnValue(FRESH)
    try {
      const wrapper = mountPage()
      await flushPromises()
      expect(useRequestIdMock).not.toHaveBeenCalled()

      auth.user = { sub: 'user-b' }
      await flushPromises()
      expect(useRequestIdMock.mock.calls).toEqual([[FRESH]])

      useRequestIdMock.mockClear()
      restoreDraft.mockResolvedValueOnce({ request_id: SAVED })
      auth.user = { sub: 'user-a' }
      await flushPromises()
      expect(useRequestIdMock.mock.calls).toEqual([[FRESH], [SAVED]])
      wrapper.unmount()
    }
    finally { uuid.mockRestore() }
  })

  it('tells the user a replayed create returned an earlier contract and clears the draft', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await pick(wrapper, A.id)
    await flushPromises()
    submitCreate.mockResolvedValueOnce({ contract: { id: 'created', contractCode: 'HĐ-01', roomId: A.id }, replayed: true })
    await create(wrapper)
    await flushPromises()
    expect(wrapper.text()).toContain('HĐ-01')
    expect(wrapper.get('[role="alert"]').text()).toBe('Hợp đồng này đã được tạo trước đó nên không có hợp đồng mới nào được tạo thêm.')
    expect(wrapper.text()).not.toContain('Đã tạo hợp đồng')
    expect(clearDraft).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('does not show the done screen when a replay returns a contract for another room', async () => {
    const FRESH = '55555555-5555-4555-8555-555555555555'
    const uuid = vi.spyOn(crypto, 'randomUUID').mockReturnValue(FRESH)
    try {
      const wrapper = mountPage()
      await flushPromises()
      await pick(wrapper, A.id)
      await flushPromises()
      submitCreate.mockResolvedValueOnce({ contract: { id: 'old', contractCode: 'HĐ-07', roomId: B.id }, replayed: true })
      await create(wrapper)
      await flushPromises()
      expect(wrapper.text()).not.toContain('Đã tạo hợp đồng')
      expect(wrapper.get('[role="alert"]').text()).toContain('HĐ-07')
      expect(useRequestIdMock).toHaveBeenCalledWith(FRESH)
      expect(clearDraft).not.toHaveBeenCalled()
      expect(input(wrapper, 'Giá thuê (đ)').exists()).toBe(true)

      submitCreate.mockResolvedValueOnce(null)
      await create(wrapper)
      await flushPromises()
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      wrapper.unmount()
    }
    finally { uuid.mockRestore() }
  })

  it('shows no replay notice for a first-time create', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await pick(wrapper, A.id)
    await flushPromises()
    submitCreate.mockResolvedValueOnce({ contract: { id: 'created', contractCode: 'HĐ-01', roomId: A.id }, replayed: false })
    await create(wrapper)
    await flushPromises()
    expect(wrapper.text()).toContain('Đã tạo hợp đồng HĐ-01')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps one autosave status region mounted from the first ready render', async () => {
    const wrapper = mountPage()
    await flushPromises()
    const region = wrapper.get('[role="status"]')
    expect(region.attributes('aria-live')).toBe('polite')
    expect(region.text()).toBe('')

    draftLastSavedAt.value = '2026-06-01T08:30:00.000Z'
    await nextTick()
    expect(wrapper.get('[role="status"]').element).toBe(region.element)
    expect(region.text()).toContain('Đã lưu bản nháp lúc')
    wrapper.unmount()
  })

  it('keeps the autosave region empty while a saved draft is preserved', async () => {
    query.room_id = B.id
    restoreDraft.mockResolvedValue({ room_id: A.id, monthly_rent: 1700 })
    const wrapper = mountPage()
    await flushPromises()
    draftSaveError.value = 'Chưa lưu được bản nháp.'
    await nextTick()
    const region = wrapper.get('[role="status"]')
    expect(region.text()).toBe('')
    wrapper.unmount()
  })
})
