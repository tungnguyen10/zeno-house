import { useDebounceFn } from '@vueuse/core'
import type { ApiSuccess } from '~/types/api'
import { createLatestGuard } from '~/utils/contracts/latest-guard'
import type { ContractCreateDraftInput } from '~/utils/validators/contract-create-draft'

// Legacy wizard draft keys (localStorage) replaced by the server draft.
const LEGACY_DRAFT_KEYS = ['contract-form:create']

const DRAFT_SAVE_ERROR = 'Chưa lưu được bản nháp. Hệ thống sẽ thử lại khi bạn tiếp tục chỉnh sửa.'

export function useContractCreateDraft(accountId: () => string) {
  const restoreGuard = createLatestGuard()
  let accountVersion = 0
  let pendingSave = Promise.resolve()
  const payload = ref<ContractCreateDraftInput | null>(null)
  const saving = ref(false)
  const lastSavedAt = ref<string | null>(null)
  const saveError = ref<string | null>(null)

  watch(accountId, () => {
    accountVersion++
    restoreGuard()
    payload.value = null
    saving.value = false
    lastSavedAt.value = null
    saveError.value = null
  }, { flush: 'sync' })

  if (typeof window !== 'undefined') {
    for (const key of LEGACY_DRAFT_KEYS) {
      try { window.localStorage.removeItem(key) }
      catch { /* ignore */ }
    }
  }

  async function restore(): Promise<ContractCreateDraftInput | null> {
    const isLatest = restoreGuard()
    if (!accountId()) return null
    const res = await apiFetch<ApiSuccess<{ payload: ContractCreateDraftInput; updatedAt: string } | null>>('/api/contracts/create-draft')
    if (!isLatest()) return null
    payload.value = res.data?.payload ?? null
    return payload.value
  }

  const flush = useDebounceFn((value: ContractCreateDraftInput, owner: string, version: number) => {
    const isCurrent = () => version === accountVersion && owner === accountId()
    pendingSave = pendingSave.then(async () => {
      if (!isCurrent()) return
      saving.value = true
      try {
        const res = await apiFetch<ApiSuccess<{ updatedAt: string }>>('/api/contracts/create-draft', {
          method: 'PUT',
          body: { payload: value },
        })
        if (isCurrent()) {
          lastSavedAt.value = res.data?.updatedAt ?? new Date().toISOString()
          saveError.value = null
        }
      }
      catch { if (isCurrent()) saveError.value = DRAFT_SAVE_ERROR }
      finally { if (isCurrent()) saving.value = false }
    })
    return pendingSave
  }, 1000)

  function schedule(value: ContractCreateDraftInput) {
    const owner = accountId()
    if (!owner) return
    restoreGuard()
    payload.value = value
    void flush(value, owner, accountVersion)
  }

  async function clear(): Promise<void> {
    const owner = accountId()
    if (!owner) return
    const version = ++accountVersion
    restoreGuard()
    saving.value = false
    payload.value = null
    lastSavedAt.value = null
    saveError.value = null
    await pendingSave
    if (version !== accountVersion || owner !== accountId()) return
    try {
      await apiFetch('/api/contracts/create-draft', { method: 'DELETE' })
    }
    catch {
      // ignore
    }
  }

  return { payload, restore, schedule, clear, saving, lastSavedAt, saveError: readonly(saveError) }
}
