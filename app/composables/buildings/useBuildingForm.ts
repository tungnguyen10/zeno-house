import type { Building } from '~/types/buildings'
import type { ApiSuccess } from '~/types/api'
import { buildingCreateWithRoomsSchema, buildingUpdateSchema } from '~/utils/validators/buildings'
import type { BuildingCreateWithRoomsInput, BuildingUpdateInput } from '~/utils/validators/buildings'
import { buildingPath, buildingSetupPath } from '~/utils/routes/operational'
import { getApiErrorDetails } from '~/utils/api-error'
import { useLocalFormDraft } from '~/composables/useLocalFormDraft'
import { useFormState } from '~/composables/useFormState'
import { sortSetupRooms, unknownSetupOutcome, useSetupOperation } from '~/composables/operations/useSetupOperation'

type DraftKey =
  | { mode: 'create' }
  | { mode: 'edit'; id: string }
  | null

interface UseBuildingFormOptions<T> {
  /** When provided, enables draft autosave under `building-form:<mode>[:id]`. */
  draftKey?: DraftKey
  /** Reactive form data ref to track dirty state and persist as draft. */
  formData?: Ref<T>
  /** Snapshot used to compute `isDirty`. Must be reactive (computed) for edit mode. */
  initialSnapshot?: MaybeRef<T | null>
  /** Replaces the post-update redirect, so the form can live inside another page. */
  onUpdated?: (building: Building) => void | Promise<void>
}

// The create form no longer has owner fields; purge them from drafts saved before that.
const REMOVED_CREATE_DRAFT_KEYS = ['ownerName', 'ownerPhone', 'ownerEmail'] as const

function buildStorageKey(key: NonNullable<DraftKey>): string {
  return key.mode === 'create'
    ? 'building-form:create'
    : `building-form:edit:${key.id}`
}

export function useBuildingForm<T = unknown>(options: UseBuildingFormOptions<T> = {}) {
  const { isLoading, errors, apiError, clearErrors, applyZodErrors, applyApiError } = useFormState()

  const storageKey = options.draftKey ? buildStorageKey(options.draftKey) : null

  const { hasDraft, isDirty, restoreDraft, clearDraft, refreshHasDraft } = useLocalFormDraft<T>({
    key: storageKey,
    formData: options.formData,
    initialSnapshot: options.initialSnapshot,
    omitKeys: options.draftKey?.mode === 'create' ? REMOVED_CREATE_DRAFT_KEYS : undefined,
  })

  const operation = useSetupOperation(() => 'building-create')
  const duplicateRoomNumbers = ref<string[]>([])

  async function submitCreate(input: Omit<BuildingCreateWithRoomsInput, 'request_id'>) {
    if (isLoading.value) return
    clearErrors()
    duplicateRoomNumbers.value = []

    const payload = { ...input, rooms: input.rooms?.length ? input.rooms : undefined }
    const result = buildingCreateWithRoomsSchema.safeParse(payload)
    if (!result.success) {
      applyZodErrors(result.error)
      return
    }

    isLoading.value = true
    try {
      const normalized = {
        ...result.data,
        description: result.data.description ?? null,
        default_electricity_rate: result.data.default_electricity_rate ?? null,
        default_water_rate: result.data.default_water_rate ?? null,
        meter_reading_day: result.data.meter_reading_day ?? null,
        billing_generation_day: result.data.billing_generation_day ?? null,
        payment_due_day: result.data.payment_due_day ?? null,
        operational_start_year: result.data.operational_start_year ?? null,
        operational_start_month: result.data.operational_start_month ?? null,
        rooms: result.data.rooms && sortSetupRooms(result.data.rooms),
      }
      const request = await operation.begin(normalized)
      if ('error' in request) {
        apiError.value = request.error
        return
      }
      let res: ApiSuccess<Building>
      try {
        res = await apiFetch<ApiSuccess<Building>>('/api/buildings', {
          method: 'POST', body: { ...normalized, request_id: request.id },
        })
      }
      catch (cause: unknown) {
        const details = getApiErrorDetails<{ reason?: string; duplicate_room_numbers?: string[] }>(cause)
        if (request.rejectedBeforeSave(cause) || details?.reason === 'BUILDING_SETUP_REQUEST_CONFLICT') {
          applyApiError(cause)
          duplicateRoomNumbers.value = details?.duplicate_room_numbers ?? []
        }
        else {
          apiError.value = unknownSetupOutcome
        }
        return
      }
      request.complete()
      clearDraft()
      clearNuxtData()
      useToast().success('Đã tạo tòa nhà. Tiếp tục thiết lập để sẵn sàng cho thuê.')
      await navigateTo(useAuthStore().canManage ? buildingSetupPath(res.data) : buildingPath(res.data))
    }
    finally {
      isLoading.value = false
    }
  }

  async function submitUpdate(id: string, input: BuildingUpdateInput) {
    if (isLoading.value) return
    clearErrors()

    const result = buildingUpdateSchema.safeParse(input)
    if (!result.success) {
      applyZodErrors(result.error)
      return
    }

    isLoading.value = true
    try {
      const res = await apiFetch<ApiSuccess<Building>>(`/api/buildings/${id}`, {
        method: 'PATCH',
        body: result.data,
      })
      clearDraft()
      if (options.onUpdated) {
        await options.onUpdated(res.data)
        return
      }
      clearNuxtData()
      await navigateTo(buildingPath(res.data))
    }
    catch (e: unknown) {
      applyApiError(e)
    }
    finally {
      isLoading.value = false
    }
  }

  return {
    isLoading,
    errors,
    apiError,
    submitCreate,
    submitUpdate,
    duplicateRoomNumbers,
    hasPendingRequest: operation.hasPendingRequest,
    clearPendingRequest() {
      if (!isLoading.value && operation.clearPendingRequest()) clearErrors()
    },
    isDirty,
    hasDraft,
    restoreDraft,
    clearDraft,
    refreshHasDraft,
  }
}
