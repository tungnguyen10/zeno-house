import type { ApiSuccess } from '~/types/api'
import type { TenantDocument, TenantDocumentAccess } from '~/types/tenant-portal'
import { uploadWithProgress } from '~/utils/upload'
import { getApiErrorMessage } from '~/utils/api-error'
import { usePwaWorkGuard } from '~/composables/usePwaWorkGuard'
import { getCurrentScope, onScopeDispose } from 'vue'

/**
 * Free-form tenant documents bound to the archived `tenant-documents`
 * convention. Uploads report progress without repeating a non-idempotent POST; the server
 * owns path/bucket selection and returns short-lived signed URLs.
 */
export function usePortalDocuments() {
  const sessionKey = usePortalSessionKey('documents')
  const { data, status, error, refresh: refreshDocuments } = useFetch<ApiSuccess<TenantDocument[]>>(
    '/api/tenant/documents',
    { key: sessionKey, default: () => ({ data: [] }) },
  )

  const documents = computed(() => data.value?.data ?? [])
  const uploading = ref(false)
  const progress = ref(0)
  const opening = ref<string | null>(null)
  const openErrors = ref<Record<string, string>>({})
  const removing = ref<string[]>([])
  const pwa = usePwaWorkGuard({
    busy: () => uploading.value || opening.value !== null || removing.value.length > 0,
  })
  let generation = 0
  let uploadController: AbortController | null = null
  let openController: AbortController | null = null
  let openTarget: Window | null = null
  const removeControllers = new Map<string, AbortController>()

  function cancelOpen() {
    openController?.abort()
    openController = null
    openTarget?.close()
    openTarget = null
    opening.value = null
  }

  function invalidateOperations() {
    generation++
    cancelOpen()
    openErrors.value = {}
    uploadController?.abort()
    uploadController = null
    for (const controller of removeControllers.values()) controller.abort()
    removeControllers.clear()
    removing.value = []
    uploading.value = false
    progress.value = 0
  }
  watch(sessionKey, invalidateOperations, { flush: 'sync' })
  if (getCurrentScope()) onScopeDispose(invalidateOperations)

  const cancelled = () => new DOMException('Thao tác đã dừng. Vui lòng thử lại trong phiên hiện tại.', 'AbortError')

  async function refresh() {
    invalidateOperations()
    await refreshDocuments()
  }

  async function open(id: string): Promise<void> {
    if (opening.value || removeControllers.has(id)) return
    const actor = sessionKey.value
    const version = generation
    const controller = new AbortController()
    openController = controller
    const isCurrent = () => actor === sessionKey.value && version === generation && !controller.signal.aborted
    const finish = pwa.beginOperation()
    let target: Window | null = null
    opening.value = id
    openErrors.value = Object.fromEntries(Object.entries(openErrors.value).filter(([documentId]) => documentId !== id))
    try {
      // Open inside the click event so mobile popup restrictions do not block
      // the destination after the fresh ownership-checked URL resolves.
      target = window.open('about:blank', '_blank')
      if (target) target.opener = null
      openTarget = target
      const response = await apiFetch<ApiSuccess<TenantDocumentAccess>>(
        `/api/tenant/documents/${encodeURIComponent(id)}/download`,
        { signal: controller.signal },
      )
      if (!isCurrent()) { target?.close(); return }
      if (data.value) {
        data.value = { ...data.value, data: data.value.data.map(document => document.id === id
          ? { ...document, signedUrl: response.data.url }
          : document) }
      }
      if (target) {
        if (!target.closed) target.location.replace(response.data.url)
      }
      else window.location.assign(response.data.url)
    }
    catch (cause) {
      target?.close()
      if (isCurrent()) {
        openErrors.value[id] = getApiErrorMessage(cause, 'Chưa mở được tài liệu. Vui lòng thử lại.')
      }
    }
    finally {
      if (isCurrent()) {
        opening.value = null
        openController = null
        openTarget = null
      }
      finish()
    }
  }

  async function upload(file: File): Promise<TenantDocument> {
    if (uploading.value) throw new Error('Đang tải tài liệu. Vui lòng đợi thao tác hiện tại hoàn tất.')
    const actor = sessionKey.value
    const version = generation
    const controller = new AbortController()
    uploadController = controller
    const isCurrent = () => actor === sessionKey.value && version === generation && !controller.signal.aborted
    const form = new FormData()
    form.append('document', file, file.name)
    uploading.value = true
    progress.value = 0
    const finish = pwa.beginOperation()
    try {
      const res = await uploadWithProgress<ApiSuccess<TenantDocument>>(
        '/api/tenant/documents',
        form,
        { retries: 0, signal: controller.signal, onProgress: pct => { if (isCurrent()) progress.value = pct } },
      )
      if (!isCurrent()) throw cancelled()
      if (data.value) data.value = { ...data.value, data: [res.data, ...data.value.data] }
      return res.data
    }
    catch (cause) {
      if (!isCurrent()) throw cancelled()
      throw cause
    }
    finally {
      if (isCurrent()) {
        uploading.value = false
        uploadController = null
      }
      finish()
    }
  }

  async function remove(id: string): Promise<void> {
    if (removeControllers.has(id)) return
    if (opening.value === id) cancelOpen()
    const actor = sessionKey.value
    const version = generation
    const controller = new AbortController()
    removeControllers.set(id, controller)
    removing.value = [...removeControllers.keys()]
    const isCurrent = () => actor === sessionKey.value && version === generation && !controller.signal.aborted
    const removed = data.value?.data.find(document => document.id === id)
    // Optimistic removal — reconcile on error.
    if (data.value) {
      data.value = { ...data.value, data: data.value.data.filter(doc => doc.id !== id) }
    }
    const finish = pwa.beginOperation()
    try {
      await apiFetch(`/api/tenant/documents/${encodeURIComponent(id)}`, { method: 'DELETE', signal: controller.signal })
      if (!isCurrent()) throw cancelled()
    }
    catch (e) {
      if (!isCurrent()) throw cancelled()
      // Restore only this document, preserving concurrent uploads/deletions.
      if (removed && data.value && !data.value.data.some(document => document.id === id)) {
        data.value = { ...data.value, data: [...data.value.data, removed]
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt)) }
      }
      throw e
    }
    finally {
      if (removeControllers.get(id) === controller) {
        removeControllers.delete(id)
        removing.value = [...removeControllers.keys()]
      }
      finish()
    }
  }

  return { documents, status, error, refresh, open, opening, openErrors, upload, remove, removing, uploading, progress }
}
