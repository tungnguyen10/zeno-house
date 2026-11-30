<script setup lang="ts">
import { isPortalPushOptInSnoozed, snoozePortalPushOptIn } from '~/composables/tenant-portal/usePortalPushSubscription'

// One-time device opt-in on portal home. The browser permission prompt is only
// requested from the "Bật thông báo" click; it never appears on its own.
const { state, permission, busy, enable } = usePortalPushSubscription()
const toast = usePortalToast()
const installBannerVisible = useState<boolean>('portal-install-banner-visible', () => false)
const iosSheetOpen = useState<boolean>('portal-install-ios-sheet-open', () => false)

const mounted = ref(false)
const snoozed = ref(false)
onMounted(() => {
  snoozed.value = isPortalPushOptInSnoozed()
  mounted.value = true
})

const needsInstall = computed(() => state.value === 'needs-install')
const visible = computed(() => mounted.value
  && !snoozed.value
  && !installBannerVisible.value
  // 'granted' + off: e.g. after logout unsubscribed this device; enabling then needs no prompt.
  && (needsInstall.value || (state.value === 'off' && (permission.value === 'default' || permission.value === 'granted'))))

function later() {
  snoozePortalPushOptIn()
  snoozed.value = true
}

async function turnOn() {
  if (needsInstall.value) {
    iosSheetOpen.value = true
    return
  }
  const result = await enable()
  if (result === 'on') toast.success('Đã bật thông báo trên thiết bị này.')
  else if (result === 'denied') toast.info('Thông báo đang bị chặn. Xem cách bật lại trong Tài khoản.')
  else if (result === 'error' || result === 'unavailable') toast.error('Chưa bật được thông báo. Hãy thử lại.')
}
</script>

<template>
  <section v-if="visible" aria-labelledby="portal-push-opt-in-title">
    <PortalCard class="flex items-start gap-3">
      <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-smoke-blue text-theme" aria-hidden="true">
        <IconBell class="h-5 w-5" />
      </span>
      <div class="min-w-0 flex-1">
        <h2 id="portal-push-opt-in-title" class="portal-type-label text-title">
          Nhận thông báo hóa đơn và tin từ quản lý
        </h2>
        <p class="mt-1 portal-type-caption text-body">
          <template v-if="needsInstall">Trên iPhone/iPad, hãy thêm Zeno vào màn hình chính rồi mở từ đó để bật thông báo.</template>
          <template v-else>Màn hình khóa chỉ hiện “Bạn có thông báo mới”; chi tiết xem trong ứng dụng.</template>
        </p>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <PortalButton size="sm" :loading="busy" @click="turnOn">Bật thông báo</PortalButton>
          <PortalButton size="sm" variant="ghost" :disabled="busy" @click="later">Để sau</PortalButton>
        </div>
      </div>
    </PortalCard>
  </section>
</template>
