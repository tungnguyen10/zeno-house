<script setup lang="ts">
import type { InvoiceProfileDisplay } from '~/types/building-invoice-profile'
import type { TenantManagementContact } from '~/types/tenant-portal'
import { usePortalToast } from '~/composables/tenant-portal/usePortalToast'
import { formatCurrencyNumber } from '~/utils/format/currency'

const props = defineProps<{
  profile: InvoiceProfileDisplay | null
  amount: number
  mode: 'outstanding' | 'history'
  /** Published management contact for this invoice's building, when known. */
  contact?: TenantManagementContact | null
}>()

const toast = usePortalToast()
type CopyField = 'amount' | 'account' | 'content'
const COPY_CONFIRMATION: Record<CopyField, string> = {
  amount: 'Đã sao chép số tiền',
  account: 'Đã sao chép số tài khoản',
  content: 'Đã sao chép nội dung chuyển khoản',
}
const copying = ref<CopyField | null>(null)
const copied = ref<CopyField | null>(null)
const copyStatus = ref('')
let copiedTimer: ReturnType<typeof setTimeout> | undefined

// Bank apps expect plain digits; separators and the currency unit cause typos.
const amountDigits = computed(() => String(Math.max(0, Math.round(props.amount))))

async function copyValue(field: CopyField, value: string) {
  if (copying.value) return
  copying.value = field
  copied.value = null
  copyStatus.value = ''
  try {
    await navigator.clipboard.writeText(value)
    copied.value = field
    copyStatus.value = COPY_CONFIRMATION[field]
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      copied.value = null
    }, 2000)
  }
  catch {
    toast.error('Không thể sao chép. Hãy nhấn giữ để sao chép thủ công.')
  }
  finally {
    copying.value = null
  }
}

onBeforeUnmount(() => {
  if (copiedTimer) clearTimeout(copiedTimer)
})
</script>

<template>
  <PortalCard v-if="profile" :padded="false">
    <div class="px-4 pt-4">
      <h2 class="portal-type-heading text-portal-title">
        {{ mode === 'outstanding' ? 'Thanh toán chuyển khoản' : 'Thông tin chuyển khoản khi phát hành' }}
      </h2>
      <p v-if="mode === 'history'" class="portal-type-caption mt-1 text-portal-body">
        Thông tin được lưu cùng hóa đơn và không thay đổi theo cấu hình hiện tại.
      </p>
    </div>

    <p data-copy-status class="sr-only" role="status" aria-live="polite">{{ copyStatus }}</p>

    <div class="mt-2 min-w-0 divide-y divide-portal-border">
      <div v-if="mode === 'outstanding'" class="flex min-w-0 items-center justify-between gap-2 px-4 py-2.5">
        <div class="min-w-0">
          <p class="portal-type-caption text-portal-body">Số tiền cần chuyển</p>
          <p class="portal-money mt-0.5 text-base font-semibold text-portal-title">
            <span>{{ formatCurrencyNumber(amount) }}</span><span class="portal-money-unit">₫</span>
          </p>
        </div>
        <PortalButton
          variant="ghost"
          size="md"
          icon-only
          aria-label="Sao chép số tiền"
          class="-mr-2 shrink-0"
          @click="copyValue('amount', amountDigits)"
        >
          <IconCheckSmall v-if="copied === 'amount'" class="size-4" aria-hidden="true" />
          <IconCopy v-else class="size-4" aria-hidden="true" />
        </PortalButton>
      </div>
      <div class="flex min-w-0 items-center justify-between gap-2 px-4 py-2.5">
        <div class="min-w-0">
          <p class="portal-type-caption text-portal-body">Số tài khoản</p>
          <p class="portal-money mt-0.5 break-all text-base font-semibold text-portal-title" translate="no">
            {{ profile.accountNumber }}
          </p>
        </div>
        <PortalButton
          v-if="mode === 'outstanding'"
          variant="ghost"
          size="md"
          icon-only
          aria-label="Sao chép số tài khoản"
          class="-mr-2 shrink-0"
          @click="copyValue('account', profile.accountNumber)"
        >
          <IconCheckSmall v-if="copied === 'account'" class="size-4" aria-hidden="true" />
          <IconCopy v-else class="size-4" aria-hidden="true" />
        </PortalButton>
      </div>
      <div class="flex min-w-0 items-center justify-between gap-2 px-4 py-2.5">
        <div class="min-w-0">
          <p class="portal-type-caption text-portal-body">Nội dung chuyển khoản</p>
          <p
            data-transfer-content
            class="mt-0.5 break-all font-mono text-base font-semibold text-portal-title"
            translate="no"
          >{{ profile.transferContent }}</p>
        </div>
        <PortalButton
          v-if="mode === 'outstanding'"
          variant="ghost"
          size="md"
          icon-only
          aria-label="Sao chép nội dung chuyển khoản"
          class="-mr-2 shrink-0"
          @click="copyValue('content', profile.transferContent)"
        >
          <IconCheckSmall v-if="copied === 'content'" class="size-4" aria-hidden="true" />
          <IconCopy v-else class="size-4" aria-hidden="true" />
        </PortalButton>
      </div>
      <div class="min-w-0 px-4 py-2.5 pb-4">
        <p class="portal-type-caption text-portal-body">Người nhận</p>
        <p class="mt-0.5 min-w-0">
          <span class="block break-words portal-type-body font-semibold text-portal-title">{{ profile.accountHolder }}</span>
          <span class="block break-words portal-type-caption text-portal-body">{{ profile.bankName }}</span>
        </p>
      </div>
    </div>
  </PortalCard>

  <PortalCard v-else>
    <h2 class="portal-type-heading text-portal-title">Chưa có thông tin chuyển khoản</h2>
    <p class="portal-type-caption mt-1 leading-relaxed text-portal-body">
      Liên hệ quản lý để xác nhận tài khoản nhận tiền của hóa đơn này.
      <template v-if="mode === 'outstanding'">Bạn cũng có thể bấm Đối chiếu ở cuối màn hình.</template>
    </p>
    <PortalManagementContact v-if="contact" :contact="contact" class="mt-2" />
  </PortalCard>
</template>
