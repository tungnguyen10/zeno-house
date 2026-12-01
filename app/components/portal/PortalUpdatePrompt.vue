<script setup lang="ts">
import { useOnline } from '@vueuse/core'
import { usePwaWorkStatus } from '~/composables/usePwaWorkGuard'
import { isPwaRouteGuarded } from '~/utils/pwa/route-policy'

const route = useRoute()
const app = useNuxtApp()
const ready = useState<boolean>('pwa-update-ready', () => false)
const updating = useState<boolean>('pwa-updating', () => false)
const error = useState<string | null>('pwa-update-error', () => null)
const sequence = useState<number>('pwa-update-sequence', () => 0)
// Release whose full explanation has already been shown; later deferred screens get a pill.
const seenSequence = useState<number>('pwa-update-seen-sequence', () => 0)
const { dirty, busy } = usePwaWorkStatus()
const online = useOnline()
const dismissed = ref(false)
const expanded = ref(false)
const { resolvedTheme } = usePortalTheme()
const portal = computed(() => route.path.startsWith('/portal'))
const activeSurface = computed(() => portal.value || route.path.startsWith('/dashboard'))
const deferredRoute = computed(() => !isPwaRouteGuarded(route.path))
const blocked = computed(() => dirty.value || busy.value || !online.value || deferredRoute.value)
const guidance = computed(() => {
  if (!online.value) return 'Kết nối mạng để tải bản cập nhật.'
  if (busy.value) return 'Chờ thao tác đang xử lý hoàn tất trước khi cập nhật.'
  if (dirty.value) return 'Lưu hoặc bỏ thay đổi đang nhập trước khi cập nhật.'
  if (deferredRoute.value) return 'Hãy lưu hoặc đóng công việc trên trang này, rồi về Tổng quan để cập nhật.'
  return 'Cập nhật sẽ tải lại trang. Thông tin đã lưu được giữ nguyên.'
})
const visible = computed(() => ready.value && activeSurface.value && !dismissed.value)
// The screen that first explains the release keeps the full card; later deferred
// screens show a compact pill until the tenant expands it.
const fullCardHere = ref(false)
const collapsed = computed(() => deferredRoute.value && !expanded.value && !fullCardHere.value && seenSequence.value === sequence.value)
// Declared first so a route change resets this screen before the view is recorded.
watch(() => route.path, () => {
  expanded.value = false
  fullCardHere.value = false
  if (ready.value && !blocked.value) dismissed.value = false
})
watch([visible, sequence, deferredRoute], ([shown]) => {
  if (!shown || !deferredRoute.value || seenSequence.value === sequence.value) return
  fullCardHere.value = true
  seenSequence.value = sequence.value
}, { immediate: true })
watch(ready, () => { dismissed.value = false })
watch(sequence, () => { dismissed.value = false })

function goToOverview() {
  if (dirty.value || busy.value || updating.value) return
  // Ordinary navigation retains each editor's existing route-leave guard.
  return navigateTo(portal.value ? '/portal' : '/dashboard')
}
</script>

<template>
  <ClientOnly>
    <Teleport to="body">
      <aside
        v-if="visible"
        class="portal-shell portal-install-host portal-safe-x fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[71] px-4 lg:bottom-4"
        data-pwa-update-host
        :data-theme="portal ? resolvedTheme : 'dark'"
        aria-labelledby="portal-update-title"
      >
        <div v-if="collapsed" class="flex justify-center lg:justify-end">
          <button
            type="button"
            data-update-pill
            class="inline-flex min-h-11 items-center gap-2 rounded-full border border-portal-border bg-portal-surface px-4 portal-type-label text-portal-title shadow-[var(--portal-elevation-raised)] [@media(hover:hover)]:hover:bg-portal-surface-muted active:bg-portal-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent"
            aria-describedby="portal-update-pill-hint"
            @click="expanded = true"
          >
            <span class="size-2 rounded-full bg-portal-accent" aria-hidden="true" />
            <span id="portal-update-title">Có phiên bản Zeno mới</span>
            <span id="portal-update-pill-hint" class="text-portal-body">· Xem</span>
          </button>
        </div>
        <div v-else class="mx-auto max-w-lg rounded-2xl border border-portal-border bg-portal-surface p-4 shadow-[var(--portal-elevation-raised)]">
          <h2 id="portal-update-title" class="portal-type-label text-portal-title">Có phiên bản Zeno mới</h2>
          <p class="portal-type-caption mt-1 text-portal-body" aria-live="polite">{{ guidance }}</p>
          <p v-if="error" role="alert" class="portal-type-caption mt-2 text-portal-danger-ink">{{ error }}</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <PortalButton size="sm" :disabled="blocked" :loading="updating" @click="app.$pwaUpdate?.apply()">Cập nhật</PortalButton>
            <PortalButton v-if="deferredRoute" size="sm" variant="secondary" :disabled="dirty || busy || updating" @click="goToOverview">Về Tổng quan</PortalButton>
            <PortalButton size="sm" variant="ghost" :disabled="updating" @click="dismissed = true">Để sau</PortalButton>
          </div>
        </div>
      </aside>
    </Teleport>
  </ClientOnly>
</template>
