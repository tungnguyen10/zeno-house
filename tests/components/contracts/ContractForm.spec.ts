import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, ref, type Ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ContractForm, { type ContractFormData } from '../../../app/components/contracts/ContractForm.vue'

// ─── useFetch mock ──────────────────────────────────────────────────────────
// Keep mutable fixtures per URL for initial lists and handover requests.

interface FetchEntry {
  data: Ref<unknown>
  refresh: ReturnType<typeof vi.fn>
}

const fetchEntries = new Map<string, FetchEntry>()

function setFetch(url: string, payload: unknown) {
  let entry = fetchEntries.get(url)
  if (!entry) {
    entry = { data: ref(payload), refresh: vi.fn(async () => {}) }
    fetchEntries.set(url, entry)
  }
  else {
    entry.data.value = payload
  }
}

beforeEach(() => {
  fetchEntries.clear()
  setFetch('/api/rooms', { data: [{ id: 'room-1', roomNumber: 'A101', floor: 1, buildingId: 'building-1', monthlyRent: 3_000_000 }] })
  setFetch('/api/buildings', { data: [{ id: 'building-1', name: 'Toa A' }] })
  setFetch('/api/contracts', { data: [], meta: { total: 0 } })
  setFetch('/api/tenants', { data: [{ id: 'tenant-1', fullName: 'An Tran', phone: '0901000001' }] })
  setFetch('/api/meter-readings/latest', { data: { electricity: null, water: null } })
})

vi.stubGlobal('useFetch', (url: string) => {
  let entry = fetchEntries.get(url)
  if (!entry) {
    entry = { data: ref(null), refresh: vi.fn(async () => {}) }
    fetchEntries.set(url, entry)
  }
  return {
    data: entry.data,
    refresh: entry.refresh,
    pending: ref(false),
    error: ref(null),
    status: ref('success'),
  }
})

vi.stubGlobal('apiFetch', async (url: string) => {
  if (!fetchEntries.has(url)) throw new Error('Unconfigured test response')
  return fetchEntries.get(url)?.data.value
})

// ─── Stubbed UI primitives ──────────────────────────────────────────────────
const passthroughInput = defineComponent({
  props: ['modelValue', 'label', 'error', 'type', 'id', 'disabled'],
  emits: ['update:modelValue', 'blur'],
  template: `
    <label>
      <span>{{ label }}</span>
      <input :id="id" :disabled="disabled" :type="type ?? 'text'" :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" @blur="$emit('blur', $event)" />
      <span v-if="error" class="error">{{ error }}</span>
    </label>
  `,
})

const passthroughSelect = defineComponent({
  props: ['modelValue', 'label', 'options', 'id', 'disabled'],
  emits: ['update:modelValue'],
  template: '<select :id="id" :disabled="disabled" :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option></select>',
})

const passthroughTextarea = defineComponent({
  props: ['modelValue', 'label', 'id'],
  emits: ['update:modelValue', 'blur'],
  template: '<textarea :id="id" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" @blur="$emit(\'blur\', $event)" />',
})

const passthroughCombobox = defineComponent({
  props: ['modelValue', 'options', 'optionKey', 'optionLabel', 'label', 'id', 'disabled'],
  emits: ['update:modelValue'],
  template: '<div class="combobox"><button :id="id" type="button" :disabled="disabled">{{ label }}</button></div>',
})

const UiButton = defineComponent({
  props: ['type', 'disabled'],
  emits: ['click'],
  template: '<button :type="type ?? \'submit\'" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
})
const UiAlert = defineComponent({ template: '<div><slot /></div>' })
const tenantPickerStub = defineComponent({
  name: 'TenantPicker',
  props: ['modelValue', 'excludeTenantIds', 'excludeContractId', 'buildingId', 'required', 'disabled', 'error', 'id'],
  emits: ['update:modelValue', 'update:linkToken', 'selected'],
  template: '<div class="tenant-picker" />',
})

const ROOM_UUID = '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b800001'
const TENANT_UUID = '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b800002'

function buildForm(overrides: Partial<ContractFormData> = {}): ContractFormData {
  return {
    room_id: '',
    tenant_id: '',
    start_date: '2026-06-01',
    end_date: '2027-06-01',
    monthly_rent: '',
    deposit: '',
    payment_due_day: '',
    occupant_count: '1',
    discount_amount: '0',
    surcharge_amount: '0',
    status: 'active',
    notes: '',
    handover_electricity_reading: '',
    handover_water_reading: '',
    handover_reading_date: '',
    ...overrides,
  }
}

function mountForm(modelValue: ContractFormData, showHandover = true, extraProps: Record<string, unknown> = {}) {
  return mount(ContractForm, {
    props: { modelValue, showHandover, ...extraProps },
    global: {
      stubs: {
        UiInput: passthroughInput,
        UiDatePicker: passthroughInput,
        InventoryItemsEditor: true,
        UiSelect: passthroughSelect,
        UiTextarea: passthroughTextarea,
        UiCombobox: passthroughCombobox,
        TenantPicker: tenantPickerStub,
        UiButton,
        UiAlert,
      },
    },
  })
}

describe('ContractForm — handover meter readings', () => {
  it('shows dated reference values and only copies a meter after the user chooses it', async () => {
    setFetch('/api/meter-readings/latest', {
      data: {
        electricity: { id: 'r-e', roomId: 'room-1', meterType: 'electricity', readingValue: 1234, readingDate: '2026-05-31', periodYear: 2026, periodMonth: 5, readingType: 'monthly' },
        water: { id: 'r-w', roomId: 'room-1', meterType: 'water', readingValue: 88, readingDate: '2026-05-31', periodYear: 2026, periodMonth: 5, readingType: 'monthly' },
      },
    })

    const wrapper = mountForm(buildForm({ room_id: 'room-1' }), true)
    await flushPromises()

    expect(wrapper.text()).toContain('Số tham khảo: 1234 kWh')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await wrapper.get('[data-test="use-handover-electricity"]').trigger('click')
    const emitted = wrapper.emitted('update:modelValue')
    const lastPayload = emitted?.at(-1)?.[0] as ContractFormData
    expect(lastPayload.handover_electricity_reading).toBe('1234')
    expect(lastPayload.handover_water_reading).toBe('')
    expect(lastPayload.handover_reading_date).toBe('2026-06-01')
  })

  it('shows soft warning when entered reading is lower than the previous reference', async () => {
    setFetch('/api/meter-readings/latest', {
      data: {
        electricity: { id: 'r-e', roomId: 'room-1', meterType: 'electricity', readingValue: 1234, readingDate: '2026-05-31', periodYear: 2026, periodMonth: 5, readingType: 'monthly' },
        water: null,
      },
    })

    const wrapper = mountForm(
      buildForm({ room_id: 'room-1', handover_electricity_reading: '1000' }),
      true,
    )
    await flushPromises()

    expect(wrapper.text()).toContain('Số mới thấp hơn số cũ')
  })

  it('clears room-specific handover data even when the next room cannot load its defaults', async () => {
    const roomA = { id: 'room-1', roomNumber: 'A101', floor: 1, buildingId: 'building-1', monthlyRent: 3000 }
    const roomB = { id: 'room-2', roomNumber: 'A102', floor: 1, buildingId: 'building-1', monthlyRent: 3500 }
    setFetch('/api/rooms', { data: [roomA, roomB] })
    const current = buildForm({
      room_id: roomA.id, monthly_rent: '3000', handover_electricity_reading: '75',
      handover_water_reading: '9', handover_reading_date: '2026-06-01',
      inventory: [{ name: 'Ghế', quantity: 1, condition: 'good', unit_value: null, note: null }],
    })
    const wrapper = mountForm(current)
    await flushPromises()

    wrapper.findAllComponents(passthroughCombobox)[0]!.vm.$emit('update:modelValue', roomB)
    const patches = wrapper.emitted<[ContractFormData]>('update:modelValue')!
    expect(patches.at(-1)?.[0]).toMatchObject({
      room_id: roomB.id, monthly_rent: '3500', handover_electricity_reading: '',
      handover_water_reading: '', handover_reading_date: '',
    })
    expect(patches.at(-1)?.[0].inventory).toBeUndefined()
    wrapper.unmount()
  })

  it('does not render the handover section when showHandover is false (edit mode)', async () => {
    const wrapper = mountForm(buildForm({ room_id: 'room-1' }), false)
    await flushPromises()

    expect(wrapper.text()).not.toContain('Số bàn giao đầu vào')
  })
})

describe('ContractForm — overhaul UI', () => {
  it('gives the tenant picker the building of the selected room', async () => {
    const wrapper = mountForm(buildForm({ room_id: 'room-1', status: 'expired' }), false)
    await flushPromises()
    expect(wrapper.findComponent({ name: 'TenantPicker' }).props('buildingId')).toBe('building-1')
  })

  it('submits the verification token of a re-linked tenant without storing it in the form data', async () => {
    const data = buildForm({ room_id: ROOM_UUID, tenant_id: TENANT_UUID, status: 'expired', monthly_rent: '3000000' })
    const wrapper = mountForm(data, false)
    await flushPromises()
    wrapper.findComponent({ name: 'TenantPicker' }).vm.$emit('update:linkToken', 'tok-1')
    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()
    expect(wrapper.emitted('submit')![0]![1]).toEqual({ tenantLinkToken: 'tok-1' })
    expect(JSON.stringify(wrapper.emitted('update:modelValue') ?? [])).not.toContain('tok-1')
  })

  it('submits without a token by default', async () => {
    const wrapper = mountForm(buildForm({ room_id: ROOM_UUID, tenant_id: TENANT_UUID, status: 'expired', monthly_rent: '3000000' }), false)
    await flushPromises()
    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()
    expect(wrapper.emitted('submit')![0]![1]).toEqual({ tenantLinkToken: null })
  })

  it('renders four numbered edit sections', async () => {
    const wrapper = mountForm(buildForm({ room_id: 'room-1', tenant_id: 'tenant-1' }), false)
    await flushPromises()

    expect(wrapper.text()).toContain('Quan hệ')
    expect(wrapper.text()).toContain('Thời hạn & Giá')
    expect(wrapper.text()).toContain('Điều khoản')
    expect(wrapper.text()).toContain('Trạng thái & Ghi chú')
  })

  it('shows room and tenant as read-only rows when editing an active contract', async () => {
    const wrapper = mountForm(buildForm({ room_id: 'room-1', tenant_id: 'tenant-1', status: 'active' }), false)
    await flushPromises()

    expect(wrapper.find('[data-test="contract-relation-readonly"]').exists()).toBe(true)
    expect(wrapper.findAll('.combobox button')).toHaveLength(0)
    expect(wrapper.text()).toContain('Hợp đồng đang chạy')
  })

  it('shows inline errors after invalid submit', async () => {
    const wrapper = mountForm(buildForm({ start_date: '', monthly_rent: '' }), true)
    await flushPromises()

    await wrapper.find('form').trigger('submit.prevent')

    expect(wrapper.text()).toContain('Giá thuê / tháng là bắt buộc')
    expect(wrapper.text()).toContain('Số điện bàn giao là bắt buộc')
    expect(wrapper.emitted('submit')).toBeUndefined()
  })

  it('shows draft restore alert and mobile sticky bar', async () => {
    const wrapper = mountForm(buildForm(), true, {
      hasDraft: true,
      draftSavedAt: '2026-06-29T00:00:00.000Z',
    })
    await flushPromises()

    expect(wrapper.text()).toContain('Có bản nháp chưa lưu')
    expect(wrapper.text()).toContain('Khôi phục')
    expect(wrapper.find('[data-test="sticky-save-bar"]').exists()).toBe(true)
  })
})
