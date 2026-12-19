<script setup lang="ts">
import { useDebounceFn } from '@vueuse/core'
import { onScopeDispose } from 'vue'
import type { ApiSuccess } from '~/types/api'
import type { Room } from '~/types/rooms'
import type { BuildingService } from '~/types/building-services'
import type { ContractWithDetails } from '~/types/contracts'
import type { ContractOccupantAddInput } from '~/utils/validators/contract-occupants'
import type { InventoryItemInput } from '~/utils/validators/inventory'
import type { VehicleRow } from '~/components/contracts/ContractVehiclesEditor.vue'
import type { ContractServiceRow } from '~/components/contracts/ContractServicesEditor.vue'
import { offersDocxExport, shouldIssueDocxAfterCreate } from '~/utils/contracts/docx-export'
import { resolveRoomQuery } from '~/utils/contracts/resolve-room-query'
import { blockForField, type ContractCreateBlock } from '~/utils/contracts/contract-create-blocks'
import { getApiErrorCode, getApiErrorDetails, getApiErrorMessage } from '~/utils/api-error'
import { applyContractDefaults, loadPrefs, resolveDefaults, savePrefs } from '~/utils/contracts/prefill-defaults'
import { HANDOVER_READING_FIELDS, readRoomInventory, type HandoverReadings } from '~/utils/contracts/handover-prefill'
import { useHandoverSuggestions } from '~/composables/contracts/useHandoverSuggestions'
import { formatDateOnlyVi } from '~/utils/format/date-only'
import type { ContractCreateDraftInput } from '~/utils/validators/contract-create-draft'
import { depositReceivedError, resolveDepositReceived, type DepositReceivedMode } from '~/utils/contracts/deposit-received'
import { createLatestGuard } from '~/utils/contracts/latest-guard'
import type { ContractDocumentReadiness } from '~/types/contract-documents'
import { checkContractDocumentReadiness, useContractDocuments } from '~/composables/contracts/useContractDocuments'
import { useContractMoveInStatus } from '~/composables/contracts/useContractMoveInStatus'

definePageMeta({ title: 'Thêm hợp đồng mới' })

const route = useRoute()
const buildingFilter = ref(typeof route.query.building_id === 'string' ? route.query.building_id : '')
const authStore = useAuthStore()
const accountId = computed(() => {
  const user: { sub?: string; id?: string } | null = authStore.user
  return user?.sub ?? user?.id ?? ''
})

// The docked action bar owns the bottom of the mobile viewport, so the tab bar steps aside.
const formMode = useAppFormMode()
onMounted(() => { formMode.value = true })
onBeforeUnmount(() => { formMode.value = false })
interface PendingOccupant { tenant_id: string; tenantName: string; move_in_date: string; billing_counted: boolean; link_token?: string }

function emptyForm() {
  return {
    room_id: '',
    tenant_id: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: '',
    monthly_rent: '',
    deposit: '',
    deposit_received_mode: 'full' as DepositReceivedMode,
    deposit_received_amount: '',
    payment_due_day: '',
    occupant_count: '1',
    notes: '',
    handover_electricity_reading: '',
    handover_water_reading: '',
    handover_reading_date: '',
  }
}
const form = ref(emptyForm())
const occupants = ref<PendingOccupant[]>([])
// Verification tokens live in page memory only; never in the server draft.
const tenantLinkToken = ref<string | null>(null)
const vehicles = ref<VehicleRow[]>([])
const services = ref<ContractServiceRow[]>([])
const servicesTouched = ref(false)
const inventory = ref<InventoryItemInput[]>([])
const showOccupantForm = ref(false)
const touched = reactive(new Set<string>())
let inventoryTouched = false
const restoredServices = ref<ContractCreateDraftInput['services']>()
const servicePrefillStatus = ref<'loading' | 'ready' | 'failed' | 'changed'>('ready')
const serviceRetry = ref(0)
const initialLoad = createLatestGuard()
const draftReady = ref(false)
const draftRestoreFailed = ref(false)
// A saved draft that does not fit this room context stays untouched until the form is submitted.
const savedDraftPreserved = ref(false)
let restoreWithRoute = true

const openBlocks = ref<Record<ContractCreateBlock, boolean>>({
  room: true, tenant: true, terms: true, handover: true,
  occupants: false, vehicles: false, services: false, inventory: false,
})
function toggleBlock(key: ContractCreateBlock) { openBlocks.value[key] = !openBlocks.value[key] }

const { errors, apiError, isLoading, submitCreate, requestId, useRequestId } = useContractForm()
const draft = useContractCreateDraft(() => accountId.value)
const createdContract = ref<ContractWithDetails | null>(null)
const createdEarlier = ref(false)
const replayConflict = ref<string | null>(null)

function newRequestId() {
  useRequestId(crypto.randomUUID())
}

// A compact autosave status line so a silently failed save is never mistaken for a saved one.
const draftStatusIsError = computed(() => !draft.saving.value && !!draft.saveError.value)
const draftStatusText = computed(() => {
  if (draft.saving.value) return 'Đang lưu bản nháp…'
  if (draft.saveError.value) return draft.saveError.value
  if (draft.lastSavedAt.value) {
    const time = new Date(draft.lastSavedAt.value).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    return `Đã lưu bản nháp lúc ${time}`
  }
  return null
})

// DOCX readiness (PR4b): drives the primary button + post-create issue.
const documentsApi = useContractDocuments(() => createdContract.value?.id ?? '')
const docReadiness = ref<ContractDocumentReadiness | null>(null)
const moveIn = useContractMoveInStatus(() => createdContract.value?.id ?? null)
const issueError = ref<string | null>(null)

const readinessGuard = createLatestGuard()
watch([() => form.value.room_id, () => form.value.tenant_id, occupants, accountId], async ([roomId, tenantId, , owner]) => {
  const isLatest = readinessGuard()
  docReadiness.value = null
  if (!roomId || !tenantId || !owner) return
  const isCurrent = () => isLatest() && roomId === form.value.room_id && tenantId === form.value.tenant_id && owner === accountId.value
  try {
    const result = await checkContractDocumentReadiness({
      room_id: roomId,
      tenant_id: tenantId,
      occupant_tenant_ids: occupants.value.map(o => o.tenant_id),
    })
    if (isCurrent()) docReadiness.value = result
  }
  catch { if (isCurrent()) docReadiness.value = null }
}, { deep: true })

// Room options (available rooms); typing searches on the server so large buildings are not truncated.
const roomSearch = ref('')
const { data: roomsData, status: roomsStatus } = useLazyFetch<ApiSuccess<Room[]> & { meta: unknown }>('/api/rooms', {
  key: computed(() => `contract-create:available-rooms:${accountId.value}`),
  query: computed(() => ({
    status: 'available',
    limit: 200,
    ...(roomSearch.value ? { q: roomSearch.value } : {}),
    ...(buildingFilter.value ? { building_id: buildingFilter.value } : {}),
  })),
})
const onRoomSearch = useDebounceFn((value: string) => { roomSearch.value = value.trim() }, 250)
const roomOptions = computed(() => accountId.value ? roomsData.value?.data ?? [] : [])
// Keeps the chosen room resolvable after a search narrows the option list.
const pickedRoom = ref<Room | null>(null)
const unresolvedRoom = ref(false)
const selectedRoom = computed(() =>
  roomOptions.value.find(r => r.id === form.value.room_id)
  ?? (pickedRoom.value?.id === form.value.room_id ? pickedRoom.value : null),
)
const buildingId = computed(() => selectedRoom.value?.buildingId ?? null)
function clearRoomContext() {
  pickedRoom.value = null
  unresolvedRoom.value = false
  touched.clear()
  services.value = []
  servicesTouched.value = false
  restoredServices.value = undefined
  servicePrefillStatus.value = 'ready'
  inventory.value = []
  inventoryTouched = false
  Object.assign(form.value, {
    room_id: '',
    monthly_rent: '',
    deposit: '',
    deposit_received_mode: 'full',
    deposit_received_amount: '',
    end_date: '',
    handover_electricity_reading: '',
    handover_water_reading: '',
    handover_reading_date: '',
  })
}

function onRoomPicked(room: Room | null) {
  if (!draftReady.value || !accountId.value || form.value.room_id === (room?.id ?? '')) return
  clearRoomContext()
  pickedRoom.value = room
  form.value.room_id = room?.id ?? ''
}

async function findAvailableRoom(id: string, useRoomOptions = true): Promise<Room | null> {
  const listed = useRoomOptions && roomOptions.value.find(room => room.id === id)
  if (listed) return listed
  const { data } = await apiFetch<ApiSuccess<Room>>(`/api/rooms/${encodeURIComponent(id)}`)
  return data.id === id && data.status === 'available' ? data : null
}

// A room restored from a link or draft may fall outside the loaded options.
const roomResolution = createLatestGuard()
watch([() => form.value.room_id, roomsStatus, accountId], async ([id, loadState, owner]) => {
  const isLatest = roomResolution()
  unresolvedRoom.value = false
  if (!id || !owner || loadState === 'pending') return
  const isCurrent = () => isLatest() && form.value.room_id === id && accountId.value === owner
  if (selectedRoom.value) {
    pickedRoom.value = selectedRoom.value
    return
  }
  try {
    const room = await findAvailableRoom(id)
    if (isCurrent()) {
      pickedRoom.value = room
      unresolvedRoom.value = !room
    }
  }
  catch { if (isCurrent()) unresolvedRoom.value = true }
})

// Each read is optional. The guard also invalidates pending reads on a clear.
const prefillGuard = createLatestGuard()
watch([buildingId, () => selectedRoom.value?.id, accountId, serviceRetry], async ([id, roomId, owner]) => {
  const isLatest = prefillGuard()
  if (!id || !roomId || !owner || !selectedRoom.value) return
  if (!touched.has('monthly_rent')) form.value.monthly_rent = String(selectedRoom.value.monthlyRent)

  servicePrefillStatus.value = 'loading'
  const [profile, svc] = await Promise.all([
    apiFetch<ApiSuccess<{ defaultTermMonths: number | null; defaultDepositMonths: number | null } | null>>(`/api/buildings/${id}/contract-profile`).catch(() => null),
    apiFetch<ApiSuccess<BuildingService[]>>(`/api/building-services?building_id=${id}`).catch(() => null),
  ])
  if (!isLatest() || form.value.room_id !== roomId || buildingId.value !== id || accountId.value !== owner) return

  const defaults = resolveDefaults({
    termMonths: profile?.data?.defaultTermMonths ?? null,
    depositMonths: profile?.data?.defaultDepositMonths ?? null,
  }, loadPrefs(owner, id))
  Object.assign(form.value, applyContractDefaults(form.value, defaults, touched))

  if (!svc) {
    servicePrefillStatus.value = 'failed'
    return
  }
  servicePrefillStatus.value = 'ready'
  if (servicesTouched.value) return

  const activeServices = (svc.data ?? []).filter(s => s.isActive)
  const savedServices = restoredServices.value
  if (savedServices?.some(row => !activeServices.some(s => s.catalogId === row.catalog_id))) {
    servicePrefillStatus.value = 'changed'
    return
  }
  services.value = savedServices?.length === 0 ? [] : activeServices.map(s => {
    const saved = savedServices?.find(row => row.catalog_id === s.catalogId)
    return {
      catalog_id: s.catalogId,
      name: s.catalog.name,
      amount: saved?.amount ?? s.defaultAmount,
      quantity: saved?.quantity ?? 1,
      is_enabled: saved?.is_enabled ?? true,
      notes: saved?.notes ?? null,
    }
  })
  servicesTouched.value = savedServices !== undefined
  restoredServices.value = undefined
})

const handoverDate = computed(() => form.value.handover_reading_date || form.value.start_date)
const {
  suggestions: handoverSuggestions,
  loading: readingsLoading,
  failed: readingsFailed,
} = useHandoverSuggestions({
  roomId: () => selectedRoom.value?.id ?? '',
  accountId: () => accountId.value,
  handoverDate: () => handoverDate.value,
})

const inventoryGuard = createLatestGuard()
watch([() => selectedRoom.value?.id, accountId], async ([id, owner]) => {
  const isLatest = inventoryGuard()
  if (!id || !owner || inventoryTouched) return
  try {
    const items = await readRoomInventory(id)
    if (isLatest() && form.value.room_id === id && accountId.value === owner && !inventoryTouched) inventory.value = items
  }
  catch { /* an empty inventory can be filled manually */ }
})

watch(accountId, (_owner, previousOwner) => {
  initialLoad()
  draftReady.value = false
  draftRestoreFailed.value = false
  savedDraftPreserved.value = false
  clearRoomContext()
  form.value = emptyForm()
  tenantLinkToken.value = null
  occupants.value = []
  vehicles.value = []
  showOccupantForm.value = false
  createdContract.value = null
  createdEarlier.value = false
  replayConflict.value = null
  moveIn.status.value = null
  issueError.value = null
  roomSearch.value = ''
  // A request id saved under another account must never be reused; the restored draft may replace this one.
  newRequestId()
  if (previousOwner) {
    restoreWithRoute = false
    buildingFilter.value = ''
  }
  void restoreForAccount()
}, { flush: 'sync' })

onScopeDispose(() => {
  initialLoad()
  roomResolution()
  prefillGuard()
  inventoryGuard()
  readinessGuard()
})

const excludeTenantIds = computed(() => [form.value.tenant_id, ...occupants.value.map(o => o.tenant_id)].filter(Boolean))
const servicesChanged = computed(() => (servicesTouched.value ? services.value.filter(s => !s.is_enabled).length + 1 : 0))

function markTouched(field: string) { touched.add(field) }

function handoverHint(meter: 'electricity' | 'water') {
  const reading = handoverSuggestions.value?.[meter]
  const unit = meter === 'electricity' ? 'kWh' : 'm³'
  return reading ? `Số tham khảo: ${reading.readingValue} ${unit} (đọc ngày ${formatDateOnlyVi(reading.readingDate)})` : undefined
}

function useHandoverReading(meter: keyof HandoverReadings) {
  const reading = handoverSuggestions.value?.[meter]
  const field = HANDOVER_READING_FIELDS[meter]
  if (!reading || form.value[field] !== '') return
  form.value.handover_reading_date = handoverDate.value
  form.value[field] = String(reading.readingValue)
  markTouched(field)
}

function retryServices() {
  serviceRetry.value++
}

function useDefaultServices() {
  restoredServices.value = undefined
  servicesTouched.value = false
  retryServices()
}

function onServicesUpdate(rows: ContractServiceRow[]) {
  restoredServices.value = undefined
  services.value = rows
  servicesTouched.value = true
}

function onInventoryUpdate(items: InventoryItemInput[]) {
  inventoryTouched = true
  inventory.value = items
}

function serviceOverrides() {
  return servicesTouched.value
    ? services.value.map(s => ({ catalog_id: s.catalog_id, amount: s.amount, quantity: s.quantity, is_enabled: s.is_enabled, notes: s.notes }))
    : undefined
}

function addPendingOccupant(input: ContractOccupantAddInput & { tenantName: string }) {
  occupants.value.push({ tenant_id: input.tenant_id, tenantName: input.tenantName || '-', move_in_date: input.move_in_date, billing_counted: input.billing_counted, link_token: input.link_token })
  showOccupantForm.value = false
}
function removePendingOccupant(tenantId: string) { occupants.value = occupants.value.filter(o => o.tenant_id !== tenantId) }

function openAndScrollTo(block: ContractCreateBlock) {
  openBlocks.value[block] = true
  nextTick(() => {
    const el = document.querySelector(`[data-block="${block}"]`)
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  })
}

function buildPayload() {
  return {
    room_id: form.value.room_id,
    tenant_id: form.value.tenant_id,
    tenant_link_token: tenantLinkToken.value || undefined,
    start_date: form.value.start_date,
    end_date: form.value.end_date,
    monthly_rent: Number(form.value.monthly_rent),
    deposit: form.value.deposit ? Number(form.value.deposit) : 0,
    deposit_received: resolveDepositReceived(form.value.deposit_received_mode, form.value.deposit, form.value.deposit_received_amount),
    payment_due_day: form.value.payment_due_day ? Number(form.value.payment_due_day) : null,
    occupant_count: form.value.occupant_count ? Number(form.value.occupant_count) : 1,
    status: 'active' as const,
    notes: form.value.notes || null,
    handover_electricity_reading: form.value.handover_electricity_reading === '' ? undefined : Number(form.value.handover_electricity_reading),
    handover_water_reading: form.value.handover_water_reading === '' ? undefined : Number(form.value.handover_water_reading),
    handover_reading_date: handoverDate.value || undefined,
    occupants: occupants.value.map(o => ({ tenant_id: o.tenant_id, move_in_date: o.move_in_date, billing_counted: o.billing_counted, ...(o.link_token ? { link_token: o.link_token } : {}) })),
    vehicles: vehicles.value.length ? vehicles.value : undefined,
    services: serviceOverrides(),
    inventory: inventory.value,
  }
}

const hasDeposit = computed(() => Number(form.value.deposit) > 0)
const depositModeOptions: { value: DepositReceivedMode, label: string }[] = [
  { value: 'full', label: 'Thu đủ' },
  { value: 'partial', label: 'Một phần' },
  { value: 'none', label: 'Chưa thu' },
]
const depositModeName = useId()
const depositReceivedAttempted = ref(false)
const depositReceivedInlineError = computed(() => {
  const message = depositReceivedError(form.value.deposit_received_mode, form.value.deposit, form.value.deposit_received_amount)
  return depositReceivedAttempted.value ? message : undefined
})

async function create(exportDocx: boolean) {
  if (!draftReady.value) return
  depositReceivedAttempted.value = true
  if (depositReceivedError(form.value.deposit_received_mode, form.value.deposit, form.value.deposit_received_amount)) {
    openAndScrollTo('terms')
    return
  }
  if (restoredServices.value !== undefined) {
    openAndScrollTo('services')
    return
  }
  if (form.value.room_id && !selectedRoom.value) {
    openAndScrollTo('room')
    return
  }
  const author = accountId.value
  if (!author) return
  replayConflict.value = null
  const payload = buildPayload()
  const sourceBuilding = buildingId.value
  const canExport = shouldIssueDocxAfterCreate(exportDocx, docReadiness.value)
  const blocks = Object.entries(openBlocks.value).filter(([, v]) => v).map(([k]) => k)
  const result = await submitCreate(payload as never)
  if (accountId.value !== author) return
  if (!result) {
    // Validation errors → open and scroll to the first offending block.
    const firstField = Object.keys(errors.value)[0]
    if (firstField) openAndScrollTo(blockForField(firstField))
    else if (apiError.value) {
      const code = getApiErrorCode(apiError.value)
      const reason = getApiErrorDetails<{ reason?: string }>(apiError.value)?.reason
      if (reason) openAndScrollTo(blockForField(reason))
      else if (code) openAndScrollTo(blockForField(code))
    }
    return
  }
  if (result.replayed && result.contract.roomId !== payload.room_id) {
    // The id belongs to an earlier contract; the contract the user entered was not created.
    newRequestId()
    replayConflict.value = `Bản nháp này trùng với hợp đồng ${result.contract.contractCode} đã được tạo trước đó nên chưa có hợp đồng mới nào được tạo. Hãy kiểm tra lại thông tin rồi tạo lại.`
    return
  }
  draftReady.value = false
  savedDraftPreserved.value = false
  createdEarlier.value = result.replayed
  createdContract.value = result.contract
  void draft.clear()
  if (sourceBuilding) {
    savePrefs(author, sourceBuilding, {
      termMonths: undefined,
      depositMonths: undefined,
      paymentDueDay: payload.payment_due_day,
      occupantCount: payload.occupant_count,
      openBlocks: blocks,
    })
  }
  // The contract is always created; DOCX issue is best-effort and never blocks it.
  if (canExport) {
    await nextTick()
    if (accountId.value !== author) return
    try {
      await documentsApi.issue({ type: 'contract', signed_date: payload.start_date })
    }
    catch (e) {
      if (accountId.value === author) issueError.value = getApiErrorMessage(e, 'Không thể xuất DOCX. Bạn có thể tạo lại ở trang hợp đồng.')
    }
  }
  if (accountId.value === author) await moveIn.refresh()
}

onMounted(() => { void restoreForAccount() })

async function restoreForAccount() {
  const owner = accountId.value
  const isLatest = initialLoad()
  const isCurrent = () => isLatest() && owner === accountId.value
  draftRestoreFailed.value = false
  savedDraftPreserved.value = false
  if (!owner) return

  const roomQuery = restoreWithRoute ? route.query.room_id : undefined
  const hasRoomLink = typeof roomQuery === 'string' && roomQuery.trim() !== ''
  try {
    const [linkedRoom, restored] = await Promise.all([
      resolveRoomQuery(roomQuery, async (code) => {
        const res = await apiFetch<ApiSuccess<{ id: string }>>(`/api/rooms/${encodeURIComponent(code)}`)
        return res.data
      }),
      draft.restore(),
    ])
    if (!isCurrent()) return

    if (restored?.request_id) useRequestId(restored.request_id)

    if (restored && (!hasRoomLink || linkedRoom === restored.room_id)) {
      let room: Room | null = null
      if (restored.room_id) {
        try { room = await findAvailableRoom(restored.room_id, false) }
        catch (error) {
          const code = getApiErrorCode(error)
          if (code !== 'NOT_FOUND' && code !== 'FORBIDDEN') throw error
        }
      }
      if (!isCurrent()) return
      if ((!restored.room_id && !buildingFilter.value) || (room && (!buildingFilter.value || room.buildingId === buildingFilter.value))) {
        pickedRoom.value = room
        applyDraft(restored)
      }
      else savedDraftPreserved.value = true
    }
    else if (restored) savedDraftPreserved.value = true
    if (linkedRoom && !form.value.room_id) form.value.room_id = linkedRoom
    await nextTick()
    if (isCurrent()) draftReady.value = true
  }
  catch { if (isCurrent()) draftRestoreFailed.value = true }
}

const savedRoomFields = [
  'monthly_rent', 'deposit', 'end_date',
  'handover_electricity_reading', 'handover_water_reading', 'handover_reading_date',
] as const

function applyDraft(restored: ContractCreateDraftInput) {
  form.value.room_id = restored.room_id ?? ''
  form.value.tenant_id = restored.tenant_id ?? ''
  form.value.start_date = restored.start_date || form.value.start_date
  form.value.payment_due_day = String(restored.payment_due_day ?? '')
  form.value.occupant_count = String(restored.occupant_count ?? 1)
  form.value.notes = restored.notes ?? ''
  vehicles.value = restored.vehicles ?? []
  occupants.value = (restored.occupants ?? []).flatMap(o => (o.tenant_id
    ? [{ tenant_id: o.tenant_id, tenantName: o.tenant_name || '-', move_in_date: o.move_in_date ?? form.value.start_date, billing_counted: o.billing_counted ?? true }]
    : []))
  if (!restored.room_id) return

  if (restored.deposit_received_mode) form.value.deposit_received_mode = restored.deposit_received_mode
  if (restored.deposit_received_amount !== undefined) form.value.deposit_received_amount = String(restored.deposit_received_amount)
  for (const field of savedRoomFields) {
    if (restored[field] === undefined) continue
    form.value[field] = String(restored[field])
    touched.add(field)
  }
  if (restored.inventory !== undefined) onInventoryUpdate(restored.inventory)
  restoredServices.value = restored.services
}

// Save edits with their room. Suggestions are fetched again when the draft opens.
watch([form, occupants, vehicles, services, inventory, touched, restoredServices, requestId], () => {
  if (!draftReady.value || savedDraftPreserved.value) return
  const roomId = form.value.room_id || undefined
  draft.schedule({
    request_id: requestId.value,
    room_id: roomId,
    tenant_id: form.value.tenant_id || undefined,
    start_date: form.value.start_date || undefined,
    monthly_rent: roomId && touched.has('monthly_rent') ? form.value.monthly_rent : undefined,
    deposit: roomId && touched.has('deposit') ? form.value.deposit : undefined,
    deposit_received_mode: roomId ? form.value.deposit_received_mode : undefined,
    deposit_received_amount: roomId && form.value.deposit_received_mode === 'partial' && form.value.deposit_received_amount ? form.value.deposit_received_amount : undefined,
    end_date: roomId && touched.has('end_date') ? form.value.end_date : undefined,
    handover_electricity_reading: roomId && touched.has('handover_electricity_reading') ? form.value.handover_electricity_reading : undefined,
    handover_water_reading: roomId && touched.has('handover_water_reading') ? form.value.handover_water_reading : undefined,
    handover_reading_date: roomId ? form.value.handover_reading_date || undefined : undefined,
    payment_due_day: form.value.payment_due_day ? Number(form.value.payment_due_day) : undefined,
    occupant_count: Number(form.value.occupant_count) || undefined,
    notes: form.value.notes || undefined,
    occupants: occupants.value.map(o => ({ tenant_id: o.tenant_id, tenant_name: o.tenantName, move_in_date: o.move_in_date, billing_counted: o.billing_counted })),
    vehicles: vehicles.value.length ? vehicles.value : undefined,
    services: roomId ? serviceOverrides() ?? restoredServices.value : undefined,
    inventory: roomId && inventoryTouched ? inventory.value : undefined,
  })
}, { deep: true })
</script>

<template>
  <div>
    <UiPageHeader
      title="Thêm hợp đồng mới"
      description="Chọn phòng, chọn khách, xác nhận điều khoản rồi tạo hợp đồng."
      :back-to="'/dashboard/contracts'"
      back-label="Danh sách hợp đồng"
    />
    <p
      v-if="draftReady"
      role="status"
      aria-live="polite"
      class="mb-2 min-h-4 text-xs"
      :class="draftStatusIsError ? 'text-ui-danger' : 'text-ui-muted'"
    >
      <template v-if="!savedDraftPreserved && draftStatusText">{{ draftStatusText }}</template>
    </p>

    <!-- Done screen -->
    <section v-if="createdContract" class="space-y-4">
      <div class="rounded-xl border border-ui-border bg-ui-surface p-5">
        <template v-if="createdEarlier">
          <p class="text-base font-semibold text-ui-primary">Hợp đồng {{ createdContract.contractCode }}</p>
          <UiAlert severity="info" class="mt-3">Hợp đồng này đã được tạo trước đó nên không có hợp đồng mới nào được tạo thêm.</UiAlert>
        </template>
        <template v-else>
          <p class="text-base font-semibold text-ui-primary">Đã tạo hợp đồng {{ createdContract.contractCode }}</p>
          <p class="mt-1 text-sm text-ui-muted">Các việc dưới đây có thể làm ngay hoặc sau, không bắt buộc để hợp đồng có hiệu lực.</p>
        </template>
        <UiAlert v-if="issueError" severity="warning" class="mt-3">{{ issueError }}</UiAlert>
      </div>
      <ContractMoveInChecklist
        :status="moveIn.status.value"
        :loading="moveIn.loading.value"
        :error="moveIn.error.value"
        @retry="moveIn.refresh()"
        @download="documentsApi.download($event)"
      />
      <div class="flex justify-end">
        <NuxtLink :to="`/dashboard/contracts/${createdContract.contractCode}`">
          <UiButton variant="primary">Xem hợp đồng</UiButton>
        </NuxtLink>
      </div>
    </section>

    <section v-else-if="!draftReady" class="rounded-xl border border-ui-border bg-ui-surface p-5">
      <p v-if="!draftRestoreFailed" class="text-sm text-ui-muted" role="status">Đang tải bản nháp hợp đồng…</p>
      <template v-else>
        <UiAlert severity="warning">Không tải được bản nháp. Hãy thử lại để giữ các chỉnh sửa đã lưu.</UiAlert>
        <UiButton type="button" variant="secondary" size="sm" class="mt-3" data-test="retry-contract-draft" @click="restoreForAccount">
          Thử lại
        </UiButton>
      </template>
    </section>

    <div v-else class="space-y-4 pb-24">
      <UiAlert v-if="apiError" severity="danger">{{ apiError }}</UiAlert>
      <UiAlert v-if="replayConflict" severity="danger">{{ replayConflict }}</UiAlert>

      <!-- Room -->
      <section data-block="room" class="rounded-xl border border-ui-border bg-ui-surface p-5">
        <h2 class="mb-3 text-sm font-semibold text-ui-primary">Phòng</h2>
        <UiCombobox
          :model-value="selectedRoom"
          :options="roomOptions"
          :option-key="(r) => r.id"
          :option-label="(r) => r.roomNumber"
          label="Phòng cho thuê"
          placeholder="Chọn phòng trống"
          search-placeholder="Tìm số phòng..."
          remote-search
          :error="errors.room_id?.[0] || (unresolvedRoom ? 'Không thể chọn phòng này. Vui lòng chọn phòng trống khác.' : undefined)"
          @search="onRoomSearch"
          @update:model-value="onRoomPicked"
        />
        <button
          v-if="buildingFilter"
          type="button"
          class="mt-2 inline-flex min-h-9 items-center text-xs text-ui-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
          @click="buildingFilter = ''"
        >
          Xem phòng của mọi tòa
        </button>
      </section>

      <!-- Tenant -->
      <section data-block="tenant" class="rounded-xl border border-ui-border bg-ui-surface p-5">
        <h2 class="mb-3 text-sm font-semibold text-ui-primary">Khách thuê</h2>
        <TenantPicker
          :model-value="form.tenant_id || null"
          :exclude-tenant-ids="occupants.map(o => o.tenant_id)"
          :building-id="buildingId"
          :error="errors.tenant_id?.[0]"
          required
          @update:model-value="(v) => form.tenant_id = v ?? ''"
          @update:link-token="(t) => tenantLinkToken = t"
        />
      </section>

      <!-- Terms -->
      <section data-block="terms" class="rounded-xl border border-ui-border bg-ui-surface p-5">
        <h2 class="mb-3 text-sm font-semibold text-ui-primary">Điều khoản</h2>
        <p class="mb-3 text-xs text-ui-muted">Điều khoản áp dụng theo mẫu mặc định của tòa.</p>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiInput :model-value="form.start_date" label="Ngày bắt đầu" type="date" :error="errors.start_date?.[0]" @update:model-value="(v) => { form.start_date = v; markTouched('start_date') }" />
          <UiInput :model-value="form.end_date" label="Ngày kết thúc" type="date" :error="errors.end_date?.[0]" @update:model-value="(v) => { form.end_date = v; markTouched('end_date') }" />
          <UiInput :model-value="form.monthly_rent" label="Giá thuê (đ)" type="number" number-mode="currency" :error="errors.monthly_rent?.[0]" @update:model-value="(v) => { form.monthly_rent = v; markTouched('monthly_rent') }" />
          <UiInput :model-value="form.deposit" label="Tiền cọc (đ)" type="number" number-mode="currency" :error="errors.deposit?.[0]" @update:model-value="(v) => { form.deposit = v; markTouched('deposit') }" />
          <fieldset v-if="hasDeposit" class="min-w-0 sm:col-span-2" data-test="deposit-received">
            <legend class="mb-1.5 text-sm font-medium text-ui-primary">Đã thu cọc</legend>
            <div class="grid grid-cols-3 gap-2">
              <label
                v-for="option in depositModeOptions" :key="option.value"
                class="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-ui-accent"
                :class="form.deposit_received_mode === option.value ? 'border-ui-accent bg-ui-surface text-ui-primary' : 'border-ui-border text-ui-muted'"
              >
                <input
                  v-model="form.deposit_received_mode" type="radio" :name="depositModeName" :value="option.value"
                  class="accent-ui-accent"
                >
                {{ option.label }}
              </label>
            </div>
            <UiInput
              v-if="form.deposit_received_mode === 'partial'"
              v-model="form.deposit_received_amount"
              label="Số đã thu"
              type="number"
              number-mode="currency"
              placeholder="0"
              class="mt-3"
              :error="depositReceivedInlineError || errors.deposit_received?.[0]"
            />
            <p class="mt-1.5 text-xs text-ui-muted">Hệ thống tạo phiếu thu cọc cùng lúc với hợp đồng.</p>
          </fieldset>
          <UiInput :model-value="form.payment_due_day" label="Ngày đến hạn (tùy chọn)" type="number" number-mode="integer" @update:model-value="(v) => form.payment_due_day = v" />
          <UiInput :model-value="form.occupant_count" label="Số người ở" type="number" number-mode="integer" @update:model-value="(v) => form.occupant_count = v" />
        </div>
        <UiTextarea :model-value="form.notes" label="Ghi chú" class="mt-3" @update:model-value="(v) => form.notes = v" />
      </section>

      <!-- Handover -->
      <section data-block="handover" class="rounded-xl border border-ui-border bg-ui-surface p-5">
        <h2 class="mb-3 text-sm font-semibold text-ui-primary">Chỉ số bàn giao</h2>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div class="space-y-2">
            <UiInput :model-value="form.handover_electricity_reading" label="Chỉ số điện" type="number" :error="errors.handover_electricity_reading?.[0]" :hint="handoverHint('electricity')" @update:model-value="(v) => { form.handover_electricity_reading = v; markTouched('handover_electricity_reading') }" />
            <UiButton
              v-if="handoverSuggestions?.electricity && form.handover_electricity_reading === ''"
              type="button"
              variant="secondary"
              size="sm"
              data-test="use-handover-electricity"
              @click="useHandoverReading('electricity')"
            >
              Dùng chỉ số điện tham khảo
            </UiButton>
          </div>
          <div class="space-y-2">
            <UiInput :model-value="form.handover_water_reading" label="Chỉ số nước" type="number" :error="errors.handover_water_reading?.[0]" :hint="handoverHint('water')" @update:model-value="(v) => { form.handover_water_reading = v; markTouched('handover_water_reading') }" />
            <UiButton
              v-if="handoverSuggestions?.water && form.handover_water_reading === ''"
              type="button"
              variant="secondary"
              size="sm"
              data-test="use-handover-water"
              @click="useHandoverReading('water')"
            >
              Dùng chỉ số nước tham khảo
            </UiButton>
          </div>
          <UiInput :model-value="form.handover_reading_date" label="Ngày đọc" type="date" hint="Để trống để dùng ngày bắt đầu hợp đồng." @update:model-value="(v) => form.handover_reading_date = v" />
        </div>
        <p class="mt-2 text-xs text-ui-muted" role="status">
          <template v-if="readingsLoading">Đang tìm chỉ số tham khảo…</template>
          <template v-else-if="readingsFailed">Không tải được chỉ số tham khảo. Bạn có thể nhập số đã đọc tại phòng.</template>
          <template v-else-if="handoverSuggestions?.electricity || handoverSuggestions?.water">Đối chiếu chỉ số thực tế tại phòng trước khi dùng số tham khảo.</template>
        </p>
      </section>

      <!-- Occupants (collapsible) -->
      <section data-block="occupants" class="rounded-xl border border-ui-border bg-ui-surface p-5">
        <button type="button" class="flex w-full items-center justify-between" @click="toggleBlock('occupants')">
          <span class="text-sm font-semibold text-ui-primary">Người ở cùng<span v-if="occupants.length"> · {{ occupants.length }}</span></span>
          <span class="text-xs text-ui-muted">{{ openBlocks.occupants ? 'Thu gọn' : 'Mở' }}</span>
        </button>
        <div v-show="openBlocks.occupants" class="mt-3 space-y-2">
          <div v-for="o in occupants" :key="o.tenant_id" class="flex items-center justify-between rounded-lg border border-ui-border px-3 py-2">
            <span class="text-sm text-ui-primary">{{ o.tenantName }}</span>
            <UiButton variant="ghost" size="sm" @click="removePendingOccupant(o.tenant_id)">Xoá</UiButton>
          </div>
          <ContractOccupantForm v-if="showOccupantForm" :exclude-tenant-ids="excludeTenantIds" :building-id="buildingId" @submit="addPendingOccupant" @cancel="showOccupantForm = false" />
          <UiButton v-else variant="secondary" size="sm" @click="showOccupantForm = true">Thêm người ở</UiButton>
        </div>
      </section>

      <!-- Vehicles (collapsible) -->
      <section data-block="vehicles" class="rounded-xl border border-ui-border bg-ui-surface p-5">
        <button type="button" class="flex w-full items-center justify-between" @click="toggleBlock('vehicles')">
          <span class="text-sm font-semibold text-ui-primary">Xe<span v-if="vehicles.length"> · {{ vehicles.length }}</span></span>
          <span class="text-xs text-ui-muted">{{ openBlocks.vehicles ? 'Thu gọn' : 'Mở' }}</span>
        </button>
        <div v-show="openBlocks.vehicles" class="mt-3">
          <ContractVehiclesEditor v-model="vehicles" />
        </div>
      </section>

      <!-- Services (collapsible) -->
      <section data-block="services" class="rounded-xl border border-ui-border bg-ui-surface p-5">
        <button type="button" class="flex w-full items-center justify-between" @click="toggleBlock('services')">
          <span class="text-sm font-semibold text-ui-primary">Dịch vụ<span v-if="servicesChanged"> · {{ servicesChanged }} thay đổi</span></span>
          <span class="text-xs text-ui-muted">{{ openBlocks.services ? 'Thu gọn' : 'Mở' }}</span>
        </button>
        <div v-show="openBlocks.services" class="mt-3">
          <template v-if="restoredServices !== undefined">
            <p v-if="servicePrefillStatus === 'loading'" class="text-sm text-ui-muted" role="status">Đang đối chiếu dịch vụ đã lưu trong bản nháp…</p>
            <template v-else>
              <UiAlert severity="warning">
                {{ servicePrefillStatus === 'changed' ? 'Một số dịch vụ trong bản nháp không còn được bật ở tòa này.' : 'Không tải được danh sách dịch vụ để áp dụng các chỉnh sửa trong bản nháp.' }}
              </UiAlert>
              <div class="mt-3 flex flex-wrap gap-2">
                <UiButton type="button" variant="secondary" size="sm" data-test="retry-contract-services" @click="retryServices">Thử lại</UiButton>
                <UiButton type="button" variant="secondary" size="sm" @click="useDefaultServices">Bỏ chỉnh sửa và dùng mặc định</UiButton>
              </div>
            </template>
          </template>
          <ContractServicesEditor v-else :model-value="services" @update:model-value="onServicesUpdate" />
        </div>
      </section>

      <!-- Inventory (collapsible) -->
      <section data-block="inventory" class="rounded-xl border border-ui-border bg-ui-surface p-5">
        <button type="button" class="flex w-full items-center justify-between" @click="toggleBlock('inventory')">
          <span class="text-sm font-semibold text-ui-primary">Nội thất<span v-if="inventory.length"> · {{ inventory.length }} món</span></span>
          <span class="text-xs text-ui-muted">{{ openBlocks.inventory ? 'Thu gọn' : 'Mở' }}</span>
        </button>
        <div v-show="openBlocks.inventory" class="mt-3">
          <InventoryItemsEditor :model-value="inventory" @update:model-value="onInventoryUpdate" />
        </div>
      </section>

      <!-- DOCX readiness hint: contract can still be created without the document. -->
      <UiAlert v-if="docReadiness && !docReadiness.ready" severity="info" data-test="docx-missing">
        Chưa đủ dữ liệu để xuất hợp đồng DOCX: {{ docReadiness.missing.map(m => m.label).join(', ') }}. Vẫn có thể tạo hợp đồng.
      </UiAlert>

      <!-- Sticky action bar -->
      <div class="fixed inset-x-0 bottom-0 z-30 border-t border-ui-border bg-ui-chrome/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md sm:static sm:border-0 sm:bg-transparent sm:p-0 sm:pb-0 sm:backdrop-blur-none">
        <div class="mx-auto flex max-w-3xl justify-end gap-2">
          <UiButton variant="secondary" :disabled="isLoading" @click="navigateTo('/dashboard/contracts')">Huỷ</UiButton>
          <UiButton variant="secondary" :loading="isLoading" @click="create(false)">Tạo hợp đồng</UiButton>
          <UiButton
            v-if="authStore.can('contract-documents.issue') && offersDocxExport(docReadiness)"
            variant="primary"
            :loading="isLoading"
            data-test="create-and-export"
            @click="create(true)"
          >
            Tạo &amp; xuất DOCX
          </UiButton>
        </div>
      </div>
    </div>
  </div>
</template>
