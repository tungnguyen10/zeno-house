<script setup lang="ts">
// Tenant portal shell — responsive app frame. On mobile it renders a native-like
// stack (sticky header + fixed bottom tab bar). On web (lg+) it becomes a
// centered app with a left navigation rail and a comfortable reading column.
// It deliberately renders NONE of the internal admin shell.
const { resolvedTheme, initialize } = usePortalTheme()
// SSR cannot know the tenant's theme; until mount the pre-paint script's choice on
// <html> styles the shell, so SSR and hydration render no data-theme at all.
const themeReady = ref(false)
const route = useRoute()
const mainRef = ref<HTMLElement | null>(null)

// The layout survives page changes. Watch the committed path, not navigation
// attempts, so cancelled form guards and data refreshes keep their position.
watch(() => route.path, () => {
  if (mainRef.value) mainRef.value.scrollTop = 0
}, { flush: 'post' })

// Branded loading splash: shown while the shared bootstrap fetch is pending, for at
// least 300 ms, then faded out. Content that is already loaded (SSR or cached) is
// never covered. Consuming the fetch here dedupes with pages via its cache key.
const { status, refresh } = usePortalBootstrap()
const resolvedAtMount = status.value === 'success' || status.value === 'error'
const minDelayElapsed = ref(resolvedAtMount)
const initialResolved = ref(resolvedAtMount)
watch(status, value => {
  if (value === 'success' || value === 'error') initialResolved.value = true
})
const showSplash = computed(() => !initialResolved.value || !minDelayElapsed.value)
const { online, reconnected } = usePortalConnection()
// Single notification coordinator for the shell; the header bell and inbox read it.
providePortalNotifications(online)
const viewport = usePortalViewport()
const { hidden: tabBarHidden } = usePortalTabBarVisibility()
const viewportStyle = computed(() => viewport.height.value ? { height: `${viewport.height.value}px`, minHeight: '0' } : undefined)
usePortalRefreshOnReturn(refresh, usePortalSessionKey('shell-return'))
let splashTimer: ReturnType<typeof setTimeout> | undefined

onMounted(() => {
  initialize()
  themeReady.value = true
  if (!minDelayElapsed.value) splashTimer = setTimeout(() => { minDelayElapsed.value = true }, 300)
})
onBeforeUnmount(() => { if (splashTimer) clearTimeout(splashTimer) })
</script>

<template>
  <div class="portal-shell flex h-[100dvh] justify-center overflow-hidden font-inter" :data-theme="themeReady ? resolvedTheme : undefined" :style="viewportStyle">
    <div class="flex h-full w-full max-w-7xl overflow-hidden bg-portal-canvas lg:border-x lg:border-portal-border lg:shadow-[var(--portal-elevation-raised)]">
      <PortalSidebar />
      <div class="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <PortalHeader />
        <div v-if="!online || reconnected" role="status" aria-live="polite" class="shrink-0 border-b border-portal-border bg-portal-accent-soft px-4 py-2 portal-type-caption text-portal-title">
          <template v-if="!online">Đang ngoại tuyến. Thông tin có thể chưa mới; cần kết nối để gửi yêu cầu hoặc kiểm tra thanh toán.</template>
          <template v-else>Đã có kết nối. Đang kiểm tra lại thông tin mới nhất.</template>
        </div>
        <main id="main-content" ref="mainRef" class="relative flex-1 overflow-y-auto overscroll-contain">
          <div class="mx-auto w-full max-w-5xl">
            <slot />
          </div>
        </main>
        <PortalTabBar v-if="!tabBarHidden" />
        <!-- Pushed screens and on-screen typing hide the tab bar; keep the home-indicator inset. -->
        <div v-else data-portal-safe-spacer class="portal-safe-bottom shrink-0 lg:hidden" aria-hidden="true" />
      </div>
    </div>
    <PortalToastHost />
    <!-- Stable, portal-scoped mount point for overlays (bottom sheets). Lives in
         the layout so it survives page transitions, and sits inside
         `.portal-shell` so teleported overlays inherit the portal tokens. -->
    <div id="portal-overlay-root" />
    <Transition
      leave-active-class="transition-opacity duration-150 [transition-timing-function:var(--portal-ease-out)] motion-reduce:transition-none"
      leave-to-class="opacity-0"
    >
      <PortalSplash v-if="showSplash" />
    </Transition>
  </div>
</template>
