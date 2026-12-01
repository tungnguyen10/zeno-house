import { getCurrentScope, onScopeDispose } from 'vue'
import type { ApiSuccess } from '~/types/api'
import type {
  TenantAnnouncementAudience,
  TenantAnnouncementAudienceMode,
  TenantAnnouncementPreview,
  TenantAnnouncementPreviewRecipient,
  TenantAnnouncementPublishResult,
} from '~/types/tenant-announcements'
import { getApiErrorCode, getApiErrorMessage } from '~/utils/api-error'
import {
  tenantAnnouncementBodySchema,
  tenantAnnouncementTitleSchema,
} from '~/utils/validators/tenant-announcements'

export type TenantAnnouncementLoadStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface TenantAnnouncementRoomOption {
  roomId: string
  roomNumber: string
  residentCount: number
}

const PREVIEW_DEBOUNCE_MS = 250

function isAbort(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === 'AbortError'
}

function firstIssue(schema: { safeParse: (value: unknown) => { success: boolean; error?: { issues: Array<{ message: string }> } } }, value: string): string | undefined {
  const result = schema.safeParse(value)
  return result.success ? undefined : result.error?.issues[0]?.message
}

/**
 * In-memory announcement draft for one building: content, audience selection, server preview and
 * an idempotent publish. One idempotency key per draft, so repeated clicks or a retry after a
 * network error never create a second send.
 */
export function useTenantAnnouncementComposer(buildingId: MaybeRefOrGetter<string>) {
  const title = ref('')
  const body = ref('')
  const mode = ref<TenantAnnouncementAudienceMode>('building')
  const roomIds = ref<string[]>([])
  const tenantIds = ref<string[]>([])
  const showErrors = ref(false)

  const residents = ref<TenantAnnouncementPreviewRecipient[]>([])
  const directoryStatus = ref<TenantAnnouncementLoadStatus>('idle')
  const directoryError = ref<string | null>(null)

  const preview = ref<TenantAnnouncementPreview | null>(null)
  const previewStatus = ref<TenantAnnouncementLoadStatus>('idle')
  const previewError = ref<string | null>(null)
  const audienceChanged = ref(false)

  const publishing = ref(false)
  const publishError = ref<string | null>(null)
  const published = ref(false)
  const idempotencyKey = crypto.randomUUID()

  const basePath = computed(() => `/api/buildings/${encodeURIComponent(toValue(buildingId))}/announcements`)

  const audience = computed<TenantAnnouncementAudience>(() => {
    if (mode.value === 'rooms') return { mode: 'rooms', ids: [...roomIds.value].sort() }
    if (mode.value === 'tenants') return { mode: 'tenants', ids: [...tenantIds.value].sort() }
    return { mode: 'building', ids: [] }
  })
  const audienceKey = computed(() => JSON.stringify(audience.value))
  const audienceSelected = computed(() => audience.value.mode === 'building' || audience.value.ids.length > 0)

  const rooms = computed<TenantAnnouncementRoomOption[]>(() => {
    const byRoom = new Map<string, TenantAnnouncementRoomOption>()
    for (const resident of residents.value) {
      const room = byRoom.get(resident.roomId) ?? { roomId: resident.roomId, roomNumber: resident.roomNumber, residentCount: 0 }
      room.residentCount += 1
      byRoom.set(resident.roomId, room)
    }
    return [...byRoom.values()].sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, 'vi', { numeric: true }))
  })

  const titleError = computed(() => (showErrors.value ? firstIssue(tenantAnnouncementTitleSchema, title.value) : undefined))
  const bodyError = computed(() => (showErrors.value ? firstIssue(tenantAnnouncementBodySchema, body.value) : undefined))
  const contentValid = computed(() =>
    tenantAnnouncementTitleSchema.safeParse(title.value).success
    && tenantAnnouncementBodySchema.safeParse(body.value).success)

  /** The preview on screen matches the current selection and can be sent as-is. */
  const previewCurrent = computed(() =>
    previewStatus.value === 'ready'
    && preview.value !== null
    && JSON.stringify(preview.value.audience) === audienceKey.value)
  /** People who will actually see it in the portal inbox (residents without an account will not). */
  const recipientCount = computed(() => (previewCurrent.value ? preview.value?.counts.inPortal ?? 0 : 0))
  const canPublish = computed(() =>
    contentValid.value && previewCurrent.value && recipientCount.value > 0 && !audienceChanged.value && !publishing.value)

  const dirty = computed(() =>
    !published.value && (title.value.trim() !== '' || body.value.trim() !== '' || mode.value !== 'building'))

  const latestPreview = createLatestApiRequest()

  async function requestPreview(target: TenantAnnouncementAudience): Promise<TenantAnnouncementPreview> {
    const response = await latestPreview<ApiSuccess<TenantAnnouncementPreview>>(`${basePath.value}/preview`, {
      method: 'POST',
      body: { audience: target },
    })
    return response.data
  }

  async function loadPreview(): Promise<void> {
    if (!audienceSelected.value) {
      preview.value = null
      previewStatus.value = 'idle'
      previewError.value = null
      return
    }
    previewStatus.value = 'loading'
    previewError.value = null
    try {
      preview.value = await requestPreview(audience.value)
      previewStatus.value = 'ready'
      if (preview.value.audience.mode === 'building') residents.value = preview.value.recipients
    }
    catch (error) {
      if (isAbort(error)) return
      previewStatus.value = 'error'
      previewError.value = getApiErrorMessage(error, 'Không tải được danh sách người nhận. Thử lại.')
    }
  }

  /** Loads the current residents of the building (room/person pickers) and the default preview. */
  async function loadDirectory(): Promise<void> {
    directoryStatus.value = 'loading'
    directoryError.value = null
    const selectingBuilding = mode.value === 'building'
    if (selectingBuilding) previewStatus.value = 'loading'
    try {
      const response = await apiFetch<ApiSuccess<TenantAnnouncementPreview>>(`${basePath.value}/preview`, {
        method: 'POST',
        body: { audience: { mode: 'building', ids: [] } },
      })
      residents.value = response.data.recipients
      directoryStatus.value = 'ready'
      const knownRooms = new Set(residents.value.map(resident => resident.roomId))
      const knownTenants = new Set(residents.value.map(resident => resident.tenantId))
      roomIds.value = roomIds.value.filter(id => knownRooms.has(id))
      tenantIds.value = tenantIds.value.filter(id => knownTenants.has(id))
      if (mode.value === 'building') {
        preview.value = response.data
        previewStatus.value = 'ready'
        previewError.value = null
      }
    }
    catch (error) {
      directoryStatus.value = 'error'
      directoryError.value = getApiErrorMessage(error, 'Không tải được danh sách cư dân. Thử lại.')
      if (selectingBuilding && mode.value === 'building') {
        previewStatus.value = 'error'
        previewError.value = directoryError.value
      }
    }
  }

  /** After AUDIENCE_CHANGED: reload residents, drop selections that left, and preview again. */
  async function reviewAudience(): Promise<void> {
    audienceChanged.value = false
    await loadDirectory()
    if (mode.value !== 'building') await loadPreview()
  }

  let debounce: ReturnType<typeof setTimeout> | undefined
  watch(audienceKey, () => {
    if (debounce) clearTimeout(debounce)
    publishError.value = null
    debounce = setTimeout(() => { void loadPreview() }, PREVIEW_DEBOUNCE_MS)
  })
  if (getCurrentScope()) onScopeDispose(() => { if (debounce) clearTimeout(debounce) })

  async function publish(): Promise<TenantAnnouncementPublishResult | null> {
    showErrors.value = true
    if (publishing.value || !canPublish.value || !preview.value) return null
    publishing.value = true
    publishError.value = null
    try {
      const response = await apiFetch<ApiSuccess<TenantAnnouncementPublishResult>>(basePath.value, {
        method: 'POST',
        body: {
          title: title.value,
          body: body.value,
          audience: audience.value,
          idempotencyKey,
          expectedRecipientIds: preview.value.recipientIds,
        },
      })
      published.value = true
      return response.data
    }
    catch (error) {
      if (getApiErrorCode(error) === 'AUDIENCE_CHANGED') {
        audienceChanged.value = true
        return null
      }
      publishError.value = getApiErrorMessage(error, 'Chưa gửi được thông báo. Kiểm tra kết nối rồi thử lại.')
      return null
    }
    finally {
      publishing.value = false
    }
  }

  return {
    title,
    body,
    mode,
    roomIds,
    tenantIds,
    showErrors,
    titleError,
    bodyError,
    residents,
    rooms,
    directoryStatus,
    directoryError,
    preview,
    previewStatus,
    previewError,
    previewCurrent,
    audienceSelected,
    audienceChanged,
    recipientCount,
    canPublish,
    publishing,
    publishError,
    published,
    dirty,
    loadDirectory,
    loadPreview,
    reviewAudience,
    publish,
  }
}
