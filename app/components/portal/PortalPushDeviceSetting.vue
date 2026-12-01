<script setup lang="ts">
import type { PortalPushState } from '~/composables/tenant-portal/usePortalPushSubscription'

// "Thông báo trên thiết bị này": per-device Web Push switch in Tài khoản. Push is
// optional; every state keeps the in-app inbox reachable.
const { state, busy, enable, disable } = usePortalPushSubscription()
const toast = usePortalToast()
const iosSheetOpen = useState<boolean>('portal-install-ios-sheet-open', () => false)

const descriptions: Record<PortalPushState, string> = {
  'checking': 'Đang kiểm tra thiết bị…',
  'on': 'Nhắc khi có hóa đơn mới hoặc tin từ quản lý. Màn hình khóa chỉ hiện “Bạn có thông báo mới”.',
  'off': 'Đang tắt. Bạn vẫn xem được thông báo trong mục Thông báo.',
  'denied': 'Thông báo đang bị chặn cho Zeno trên thiết bị này. Để bật lại, mở cài đặt thông báo của trình duyệt hoặc điện thoại, chọn Cho phép cho Zeno, rồi quay lại trang này.',
  'needs-install': 'Trên iPhone/iPad, hãy thêm Zeno vào màn hình chính rồi mở từ đó để bật thông báo.',
  'unsupported': 'Trình duyệt này không hỗ trợ thông báo trên thiết bị. Bạn vẫn xem được mọi thông báo trong mục Thông báo.',
  'not-configured': 'Thông báo trên thiết bị chưa sẵn sàng. Bạn vẫn xem được mọi thông báo trong mục Thông báo.',
}

const hasSwitch = computed(() => state.value === 'on' || state.value === 'off' || state.value === 'checking')
const checked = computed(() => state.value === 'on')
const showInboxLink = computed(() => state.value === 'unsupported' || state.value === 'not-configured')

async function toggle() {
  if (busy.value || state.value === 'checking') return
  if (checked.value) {
    if (await disable() === 'off') toast.success('Đã tắt thông báo trên thiết bị này.')
    return
  }
  const result = await enable()
  if (result === 'on') toast.success('Đã bật thông báo trên thiết bị này.')
  else if (result === 'error' || result === 'unavailable') toast.error('Chưa bật được thông báo. Hãy thử lại.')
}
</script>

<template>
  <PortalCard>
    <div class="flex items-start gap-3">
      <div class="min-w-0 flex-1">
        <p id="portal-push-device-title" class="portal-type-body font-semibold text-portal-title">
          Thông báo trên thiết bị này
        </p>
        <p id="portal-push-device-description" class="mt-0.5 portal-type-caption text-portal-body" aria-live="polite">
          {{ busy ? 'Đang cập nhật…' : descriptions[state] }}
        </p>
      </div>
      <button
        v-if="hasSwitch"
        type="button"
        role="switch"
        :aria-checked="checked"
        :aria-busy="busy"
        aria-labelledby="portal-push-device-title"
        aria-describedby="portal-push-device-description"
        :disabled="busy || state === 'checking'"
        class="group -my-1 -mr-1 flex h-11 w-14 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent disabled:cursor-not-allowed"
        @click="toggle"
      >
        <span
          class="relative inline-flex h-7 w-12 items-center rounded-full p-0.5 transition-colors [transition-duration:var(--portal-motion-micro)] [transition-timing-function:var(--portal-ease-out)] group-disabled:opacity-50 motion-reduce:transition-none"
          :class="checked ? 'bg-portal-accent' : 'bg-portal-border-control'"
          aria-hidden="true"
        >
          <span
            class="size-6 rounded-full bg-ui-knob shadow-[var(--portal-elevation-resting)] transition-transform [transition-duration:var(--portal-motion-micro)] [transition-timing-function:var(--portal-ease-out)] motion-reduce:transition-none"
            :class="checked ? 'translate-x-5' : 'translate-x-0'"
          />
        </span>
      </button>
    </div>
    <div v-if="state === 'needs-install' || showInboxLink" class="mt-3">
      <PortalButton v-if="state === 'needs-install'" size="sm" variant="secondary" @click="iosSheetOpen = true">Xem cách cài</PortalButton>
      <NuxtLink
        v-else
        to="/portal/notifications"
        class="inline-flex min-h-11 items-center rounded-xl px-1 portal-type-label text-portal-accent [@media(hover:hover)]:hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent"
      >
        Mở mục Thông báo
      </NuxtLink>
    </div>
  </PortalCard>
</template>
