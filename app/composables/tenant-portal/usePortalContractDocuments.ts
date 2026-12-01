import type { ApiSuccess } from '~/types/api'
import type { TenantContractDocument } from '~/types/tenant-contract-documents'
import { getApiErrorMessage } from '~/utils/api-error'
import { getCurrentScope, onScopeDispose } from 'vue'
import { usePwaWorkGuard } from '~/composables/usePwaWorkGuard'

export function usePortalContractDocuments() {
  const key = usePortalSessionKey('contract-documents')
  const { data, status, error, refresh } = useFetch<ApiSuccess<TenantContractDocument[]>>(
    '/api/tenant/contract-documents', { key, default: () => ({ data: [] }) },
  )
  const downloading = ref<string | null>(null)
  const downloadError = ref<string | null>(null)
  const pwa = usePwaWorkGuard({ busy: () => Boolean(downloading.value) })
  let generation = 0
  let disposed = false
  let active: { controller: AbortController; close: () => void } | null = null
  function invalidate() {
    generation += 1
    active?.controller.abort()
    active?.close()
    active = null
    downloading.value = null
    downloadError.value = null
  }
  watch(key, invalidate, { flush: 'sync' })
  if (getCurrentScope()) onScopeDispose(() => { disposed = true; invalidate() })

  async function download(id: string) {
    if (disposed || downloading.value) return
    const actor = key.value
    const requestGeneration = ++generation
    const controller = new AbortController()
    const isCurrent = () => !disposed && !controller.signal.aborted
      && actor === key.value && requestGeneration === generation
    let target: Window | null = null
    let closed = false
    function closeTarget() {
      if (closed) return
      closed = true
      target?.close()
    }
    active = { controller, close: closeTarget }
    const finish = pwa.beginOperation()
    downloading.value = id
    downloadError.value = null
    try {
      // Open synchronously so mobile browsers do not block a tab after the request resolves.
      target = window.open('about:blank', '_blank')
      if (target) target.opener = null
      const response = await apiFetch<ApiSuccess<{ url: string; expiresIn: number }>>(
        `/api/tenant/contract-documents/${encodeURIComponent(id)}/download`,
        { signal: controller.signal },
      )
      if (!isCurrent()) { closeTarget(); return }
      if (target) target.location.replace(response.data.url)
      else window.location.assign(response.data.url)
    }
    catch (cause) {
      closeTarget()
      if (isCurrent()) downloadError.value = getApiErrorMessage(cause, 'Không tải được hợp đồng. Vui lòng thử lại.')
    }
    finally {
      finish()
      if (isCurrent()) {
        downloading.value = null
        active = null
      }
    }
  }

  return { documents: computed(() => data.value?.data ?? []), status, error, refresh, downloading, downloadError, download }
}
