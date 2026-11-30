import type { ApiSuccess } from '~/types/api'
import type { BuildingQaCloneResult } from '~/types/buildings'
import { getApiErrorMessage } from '~/utils/api-error'
import { buildingQaCloneSchema } from '~/utils/validators/buildings'

/**
 * Create-QA-copy dialog state. One idempotency key per dialog session: a retry after a lost
 * response returns the QA building that was already created instead of making a second one.
 */
export function useBuildingQaClone(
  buildingIdentifier: MaybeRef<string>,
  sourceName: () => string | null | undefined,
) {
  const name = ref('')
  const nameError = ref<string | null>(null)
  const error = ref<string | null>(null)
  const submitting = ref(false)
  let idempotencyKey = crypto.randomUUID()

  function reset() {
    name.value = `QA - ${sourceName() ?? ''}`.trim()
    nameError.value = null
    error.value = null
    idempotencyKey = crypto.randomUUID()
  }

  async function submit(): Promise<BuildingQaCloneResult | null> {
    if (submitting.value) return null
    error.value = null
    const parsed = buildingQaCloneSchema.safeParse({ name: name.value, idempotency_key: idempotencyKey })
    if (!parsed.success) {
      nameError.value = parsed.error.issues.find(issue => issue.path[0] === 'name')?.message ?? null
      if (!nameError.value) error.value = 'Không thể tạo bản sao QA. Vui lòng thử lại.'
      return null
    }
    nameError.value = null
    submitting.value = true
    try {
      const response = await apiFetch<ApiSuccess<BuildingQaCloneResult>>(
        `/api/buildings/${encodeURIComponent(toValue(buildingIdentifier))}/qa-clone`,
        { method: 'POST', body: parsed.data },
      )
      return response.data
    }
    catch (cause) {
      error.value = getApiErrorMessage(cause, 'Không thể tạo bản sao QA. Vui lòng thử lại.')
      return null
    }
    finally {
      submitting.value = false
    }
  }

  return { name, nameError, error, submitting, reset, submit }
}
