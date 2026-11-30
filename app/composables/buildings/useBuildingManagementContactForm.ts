import type { ApiSuccess } from '~/types/api'
import type { BuildingManagementContact } from '~/types/buildings'
import { getApiErrorMessage } from '~/utils/api-error'
import { buildingManagementContactSchema } from '~/utils/validators/building-management-contact'

type ContactField = 'management_contact_phone' | 'management_contact_zalo'

/** Form state for the tenant-facing management phone/Zalo of one building. */
export function useBuildingManagementContactForm(buildingIdentifier: MaybeRef<string>) {
  const phone = ref('')
  const zalo = ref('')
  const errors = ref<Partial<Record<ContactField, string>>>({})
  const apiError = ref<string | null>(null)
  const saving = ref(false)

  function reset(current: { phone: string | null, zalo: string | null }) {
    phone.value = current.phone ?? ''
    zalo.value = current.zalo ?? ''
    errors.value = {}
    apiError.value = null
  }

  async function submit(): Promise<BuildingManagementContact | null> {
    if (saving.value) return null
    apiError.value = null
    const parsed = buildingManagementContactSchema.safeParse({
      management_contact_phone: phone.value,
      management_contact_zalo: zalo.value,
    })
    if (!parsed.success) {
      errors.value = Object.fromEntries(parsed.error.issues.map(issue => [issue.path[0], issue.message]))
      return null
    }
    errors.value = {}
    saving.value = true
    try {
      const response = await apiFetch<ApiSuccess<BuildingManagementContact>>(
        `/api/buildings/${encodeURIComponent(toValue(buildingIdentifier))}/management-contact`,
        { method: 'PUT', body: parsed.data },
      )
      phone.value = response.data.phone ?? ''
      zalo.value = response.data.zalo ?? ''
      return response.data
    }
    catch (cause) {
      apiError.value = getApiErrorMessage(cause, 'Không lưu được liên hệ ban quản lý. Vui lòng thử lại.')
      return null
    }
    finally {
      saving.value = false
    }
  }

  return { phone, zalo, errors, apiError, saving, reset, submit }
}
