<script setup lang="ts">
const route = useRoute()
const authStore = useAuthStore()
const updateReady = useState<boolean>('pwa-update-ready', () => false)
const { resolvedTheme, initialize } = usePortalTheme()
const {
  showInstallPrompt,
  showIosGuide,
  isAppleMobile,
  isSafari,
  promptInstall,
  dismiss,
} = usePortalInstall()

// Never surface on first paint — wait a few seconds after mount.
const ready = ref(false)
// Shared so the push opt-in and device setting can open the same iOS guide.
const iosSheetOpen = useState<boolean>('portal-install-ios-sheet-open', () => false)
let readyTimer: ReturnType<typeof setTimeout> | undefined

onMounted(() => {
  initialize()
  readyTimer = setTimeout(() => (ready.value = true), 4000)
})

onBeforeUnmount(() => {
  if (readyTimer) clearTimeout(readyTimer)
})

const showBanner = computed(() => (
  authStore.isAuthenticated
  && !updateReady.value
  && (isPortalRoute.value || isDashboardRoute.value)
  && ready.value
  && (showInstallPrompt.value || showIosGuide.value)
))
const isPortalRoute = computed(() => route.path.startsWith('/portal'))
// Admin dashboard also has a floating mobile tab bar now — sit above it too.
const isDashboardRoute = computed(() => route.path.startsWith('/dashboard'))
const installTheme = computed(() => isPortalRoute.value ? resolvedTheme.value : 'dark')
// The push opt-in card stays hidden while this banner is on screen.
const bannerVisible = useState<boolean>('portal-install-banner-visible', () => false)
watch(showBanner, (value) => { bannerVisible.value = value }, { immediate: true })
onBeforeUnmount(() => { bannerVisible.value = false })

async function onInstall() {
  if (isAppleMobile.value) {
    iosSheetOpen.value = true
    return
  }
  const outcome = await promptInstall()
  if (outcome !== 'unavailable') dismiss()
}
</script>

<template>
  <div>
    <Teleport to="body">
      <Transition
        enter-active-class="transition-[opacity,transform] duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
        leave-active-class="transition-[opacity,transform] duration-200 [transition-timing-function:cubic-bezier(0.32,0,0.67,0)] motion-reduce:transition-none"
        enter-from-class="opacity-0 translate-y-4"
        leave-to-class="opacity-0 translate-y-4"
      >
        <div
          v-if="showBanner"
          class="portal-shell portal-install-host portal-safe-x fixed inset-x-0 z-[70] px-4"
          :class="isPortalRoute ? 'bottom-[calc(6rem+env(safe-area-inset-bottom))] lg:bottom-4' : isDashboardRoute ? 'bottom-[calc(6rem+env(safe-area-inset-bottom))] lg:bottom-4' : 'bottom-4'"
          :data-theme="installTheme"
        >
          <div class="flex items-center gap-3 rounded-2xl border border-portal-border bg-portal-surface p-3 m-1.5 shadow-lg">
            <span class="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-portal-accent-soft text-portal-accent sm:flex">
              <IconBrand class="h-6 w-6" aria-hidden="true" />
            </span>
            <div class="min-w-0 flex-1">
              <p class="text-sm font-semibold text-portal-title">Cài đặt ứng dụng Zeno</p>
              <p class="hidden text-xs text-portal-body min-[360px]:block">Mở nhanh từ màn hình chính, như một ứng dụng.</p>
            </div>
            <PortalButton size="sm" class="whitespace-nowrap" @click="onInstall">Cài đặt</PortalButton>
            <button
              type="button"
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-portal-body [@media(hover:hover)]:hover:bg-portal-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent"
              aria-label="Bỏ qua"
              @click="dismiss"
            >
              <IconX class="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </Transition>
    </Teleport>

    <PortalBottomSheet v-model="iosSheetOpen" title="Thêm vào màn hình chính" :theme="installTheme">
      <ol class="space-y-4 py-2">
        <li class="flex items-start gap-3">
          <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-portal-accent-soft text-sm font-semibold text-portal-accent">1</span>
          <p class="text-sm text-portal-title">
            Nhấn <span class="font-semibold">Chia sẻ</span><IconArrowUp class="mx-1 inline h-4 w-4 text-portal-accent" aria-hidden="true" />.
            Nếu không thấy nút này, mở menu <span class="font-semibold">Thêm</span> (…) rồi chọn Chia sẻ.
          </p>
        </li>
        <li class="flex items-start gap-3">
          <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-portal-accent-soft text-sm font-semibold text-portal-accent">2</span>
          <p class="text-sm text-portal-title">
            Cuộn xuống và chọn <span class="font-semibold">Thêm vào Màn hình chính</span>.
          </p>
        </li>
        <li class="flex items-start gap-3">
          <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-portal-accent-soft text-sm font-semibold text-portal-accent">3</span>
          <p class="text-sm text-portal-title">
            Bật <span class="font-semibold">Mở dưới dạng ứng dụng web</span>.
          </p>
        </li>
        <li class="flex items-start gap-3">
          <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-portal-accent-soft text-sm font-semibold text-portal-accent">4</span>
          <p class="text-sm text-portal-title">
            Nhấn <span class="font-semibold">Thêm</span> để cài đặt Zeno.
          </p>
        </li>
      </ol>
      <p v-if="!isSafari" class="mb-4 text-xs text-portal-body">
        Nếu không thấy lựa chọn này, hãy mở trang bằng Safari rồi thực hiện lại.
      </p>
      <PortalButton data-autofocus block class="mt-2" @click="dismiss(); iosSheetOpen = false">Đã hiểu</PortalButton>
    </PortalBottomSheet>
  </div>
</template>
