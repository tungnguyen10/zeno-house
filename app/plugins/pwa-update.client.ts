import { registerSW } from 'virtual:pwa-register'
import { createPwaUpdateController, hasPendingPwaWork, observePwaControllerChanges } from '~/utils/pwa/update-controller'
import { usePwaWorkStatus } from '~/composables/usePwaWorkGuard'
import { isPwaRouteGuarded } from '~/utils/pwa/route-policy'

export default defineNuxtPlugin(() => {
  const router = useRouter()
  const ready = useState<boolean>('pwa-update-ready', () => false)
  const updating = useState<boolean>('pwa-updating', () => false)
  const error = useState<string | null>('pwa-update-error', () => null)
  const sequence = useState<number>('pwa-update-sequence', () => 0)
  const work = usePwaWorkStatus()
  let timer: ReturnType<typeof setTimeout> | undefined
  let registration: ServiceWorkerRegistration | undefined
  let announcedWorker: ServiceWorker | null = null
  const registrationCleanup: Array<() => void> = []

  function announceWaiting(worker: ServiceWorker) {
    if (!controller.onWaiting(worker)) return
    announcedWorker = worker
    sequence.value += 1
    ready.value = true
    error.value = null
  }

  function checkWaiting() {
    if (registration?.waiting) announceWaiting(registration.waiting)
  }

  function observeRegistration(value: ServiceWorkerRegistration) {
    const observed = new WeakSet<ServiceWorker>()
    const trackInstalling = () => {
      const worker = value.installing
      if (!worker || observed.has(worker)) return
      observed.add(worker)
      const onStateChange = () => {
        if (worker.state === 'installed' && value.active) announceWaiting(worker)
        if (worker.state === 'activated' || worker.state === 'redundant') worker.removeEventListener('statechange', onStateChange)
      }
      worker.addEventListener('statechange', onStateChange)
      registrationCleanup.push(() => worker.removeEventListener('statechange', onStateChange))
      onStateChange()
    }
    value.addEventListener('updatefound', trackInstalling)
    registrationCleanup.push(() => value.removeEventListener('updatefound', trackInstalling))
    trackInstalling()
    checkWaiting()
  }

  const isBlocked = () => !navigator.onLine || work.blocked.value
    || !isPwaRouteGuarded(router.currentRoute.value.path) || hasPendingPwaWork(document)

  const controller = createPwaUpdateController({
    isBlocked,
    activate: async () => {
      // Check at the message boundary, without an async registration wait that
      // could activate after a draft or mutation started in this tab.
      if (isBlocked()) throw new Error('PWA update is blocked')
      if (!registration?.waiting) throw new Error('No waiting service worker')
      registration.waiting.postMessage({ type: 'SKIP_WAITING' })
    },
    reload: () => window.location.reload(),
  })

  registerSW({
    immediate: true,
    onNeedRefresh: checkWaiting,
    // Suppress Workbox's automatic reload. Native controller changes below also
    // cover a first-visit tab that stays open until a later application update.
    onNeedReload() {},
    onRegisteredSW(_url, value) {
      registration = value
      if (value) observeRegistration(value)
    },
    onRegisterError() { error.value = 'Chưa kiểm tra được bản cập nhật. Bạn vẫn có thể sử dụng ứng dụng khi có mạng.' },
  })

  const stopWatchingController = navigator.serviceWorker
    ? observePwaControllerChanges(navigator.serviceWorker, () => {
        if (timer) clearTimeout(timer)
        const current = navigator.serviceWorker.controller
        if (current && current !== announcedWorker) {
          announcedWorker = current
          sequence.value += 1
        }
        ready.value = true
        updating.value = false
        controller.onActivated()
      })
    : () => {}
  if (import.meta.hot) import.meta.hot.dispose(() => {
    stopWatchingController()
    registrationCleanup.forEach(cleanup => cleanup())
    if (timer) clearTimeout(timer)
    document.removeEventListener('visibilitychange', checkOnReturn)
  })

  function checkOnReturn() {
    if (document.visibilityState === 'visible' && navigator.onLine) void registration?.update().catch(() => {})
  }
  document.addEventListener('visibilitychange', checkOnReturn)

  async function applyUpdate() {
    if (updating.value) return
    error.value = null
    if (isBlocked()) {
      error.value = !navigator.onLine
        ? 'Cần kết nối mạng để cập nhật.'
        : work.busy.value || hasPendingPwaWork(document)
          ? 'Hãy chờ thao tác đang xử lý hoàn tất, rồi cập nhật.'
          : work.dirty.value
            ? 'Hãy lưu hoặc bỏ thay đổi đang nhập, rồi cập nhật.'
            : 'Hãy lưu hoặc đóng công việc, rồi về Tổng quan để cập nhật.'
      return
    }
    updating.value = true
    try {
      const accepted = await controller.apply()
      if (!accepted) { updating.value = false; return }
      if (!updating.value) return
      timer = setTimeout(() => {
        updating.value = false
        error.value = 'Bản cập nhật chưa sẵn sàng. Bạn có thể thử lại sau.'
      }, 12_000)
    }
    catch {
      updating.value = false
      error.value = 'Chưa cập nhật được. Hãy kiểm tra kết nối và thử lại.'
    }
  }

  return { provide: { pwaUpdate: { apply: applyUpdate } } }
})
