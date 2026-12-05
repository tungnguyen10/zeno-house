import { computed, getCurrentInstance, onMounted, ref } from 'vue'
import { getApiErrorDetails, type ApiErrorLike } from '~/utils/api-error'
import { portalSessionIdentity } from '~/utils/tenant-portal/session'
import type { QuickRoomInput } from '~/utils/validators/buildings'

interface PendingSetup {
  id: string
  fingerprint: string
}

export const unknownSetupOutcome = 'Chưa xác nhận được kết quả. Hãy gửi lại cùng nội dung để kiểm tra thao tác trước.'

const changedSetupIntent = 'Nội dung đã thay đổi. Hãy gửi lại nội dung ban đầu hoặc xác nhận đã kiểm tra kết quả trước khi tạo mới.'
const setupUnavailable = 'Không thể lưu yêu cầu để thử lại an toàn. Vui lòng kiểm tra phiên đăng nhập và bộ nhớ của trình duyệt.'

export function sortSetupRooms<T extends QuickRoomInput>(rooms: T[]): T[] {
  return [...rooms].sort((a, b) => {
    if (a.room_number < b.room_number) return -1
    if (a.room_number > b.room_number) return 1
    return 0
  })
}

function readPending(key: string): PendingSetup | null {
  const stored = window.sessionStorage.getItem(key)
  if (!stored) return null
  const pending = JSON.parse(stored) as Partial<PendingSetup> | null
  return typeof pending?.id === 'string' && typeof pending.fingerprint === 'string'
    ? { id: pending.id, fingerprint: pending.fingerprint }
    : null
}

async function fingerprintIntent(id: string, intent: object) {
  const bytes = new TextEncoder().encode(JSON.stringify([id, intent]))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function useSetupOperation(target: () => string) {
  const storageVersion = ref(0)
  const ready = ref(!getCurrentInstance() && typeof window !== 'undefined')
  if (getCurrentInstance()) onMounted(() => { ready.value = true })

  function storageKey() {
    const account = portalSessionIdentity(useAuthStore().user)
    return account ? `zeno:setup:v1:${encodeURIComponent(account)}:${target()}` : null
  }

  const hasPendingRequest = computed(() => {
    if (!ready.value) return false
    void storageVersion.value
    try {
      const key = storageKey()
      return !!key && readPending(key) !== null
    }
    catch {
      return false
    }
  })

  function clearPendingRequest() {
    try {
      const key = storageKey()
      if (!key) return false
      window.sessionStorage.removeItem(key)
      storageVersion.value++
      return true
    }
    catch {
      return false
    }
  }

  async function begin(intent: object): Promise<
    | { error: string }
    | { id: string; complete: () => void; rejectedBeforeSave: (cause: unknown) => boolean }
  > {
    try {
      const key = storageKey()
      if (!key) return { error: setupUnavailable }
      const prior = readPending(key)
      const id = prior?.id ?? crypto.randomUUID()
      const fingerprint = await fingerprintIntent(id, intent)
      if (storageKey() !== key || readPending(key)?.id !== prior?.id) return { error: setupUnavailable }
      if (prior && prior.fingerprint !== fingerprint) return { error: changedSetupIntent }

      window.sessionStorage.setItem(key, JSON.stringify({ id, fingerprint }))
      storageVersion.value++

      const complete = () => {
        try {
          if (readPending(key)?.id === id) window.sessionStorage.removeItem(key)
          storageVersion.value++
        }
        catch {
          // Keep the recoverable request if storage becomes unavailable after sending.
        }
      }

      function rejectedBeforeSave(cause: unknown) {
        const status = (cause as ApiErrorLike | null)?.statusCode
        const reason = getApiErrorDetails<{ reason?: string }>(cause)?.reason
        if (reason === 'BUILDING_SETUP_REQUEST_CONFLICT') return false
        // A permission or validation change may reject a replay before the server checks its operation ID.
        if (prior && reason !== 'ROOM_BATCH_DUPLICATE') return false
        if (status === undefined || ![400, 401, 403, 404, 409, 422].includes(status)) return false
        complete()
        return true
      }

      return { id, complete, rejectedBeforeSave }
    }
    catch {
      return { error: setupUnavailable }
    }
  }

  return { begin, hasPendingRequest, clearPendingRequest }
}
