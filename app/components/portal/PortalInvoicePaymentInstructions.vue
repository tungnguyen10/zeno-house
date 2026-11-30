<script setup lang="ts">
import type { InvoiceProfileDisplay } from '~/types/building-invoice-profile'
import { usePortalToast } from '~/composables/tenant-portal/usePortalToast'
import { formatCurrencyNumber } from '~/utils/format/currency'

const props = defineProps<{
  profile: InvoiceProfileDisplay | null
  amount: number
  mode: 'outstanding' | 'history'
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
const qrFailed = ref(false)
const savingQr = ref(false)
watch(() => props.profile?.qrImageUrl, () => { qrFailed.value = false })
let copiedTimer: ReturnType<typeof setTimeout> | undefined

// Bank apps expect plain digits; separators and the currency unit cause typos.
const amountDigits = computed(() => String(Math.max(0, Math.round(props.amount))))
const qrAvailable = computed(() => Boolean(props.profile?.qrImageUrl) && !qrFailed.value)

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

function qrFileName(): string {
  const reference = props.profile?.transferContent.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '')
  return `ma-qr-${reference || 'chuyen-khoan'}.png`
}

async function saveQr() {
  const url = props.profile?.qrImageUrl
  if (!url || savingQr.value) return
  savingQr.value = true
  try {
    // Signed URLs are short-lived; never let the browser reuse a cached copy.
    const response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) throw new Error('QR unavailable')
    const blob = await response.blob()
    const file = new File([blob], qrFileName(), { type: blob.type || 'image/png' })
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }) && navigator.share) {
      try {
        await navigator.share({ files: [file], title: 'Mã QR chuyển khoản' })
        return
      }
      catch (error) {
        // iOS drops the tap's user activation while the QR downloads and refuses
        // share(); fall through to saving the file instead of failing.
        if ((error as { name?: string } | null)?.name !== 'NotAllowedError') throw error
      }
    }
    const objectUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = file.name
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  }
  catch (error) {
    // Dismissing the share sheet is a choice, not a failure.
    if ((error as { name?: string } | null)?.name === 'AbortError') return
    toast.error('Chưa lưu được mã QR. Hãy nhấn giữ ảnh QR để lưu.')
  }
  finally {
    savingQr.value = false
  }
}

onBeforeUnmount(() => {
  if (copiedTimer) clearTimeout(copiedTimer)
})
</script>

<template>
  <PortalCard v-if="profile">
    <h2 class="portal-type-heading text-portal-title">
      {{ mode === 'outstanding' ? 'Thanh toán chuyển khoản' : 'Thông tin chuyển khoản khi phát hành' }}
    </h2>
    <p class="portal-type-caption mt-1 text-portal-body">
      {{ mode === 'outstanding'
        ? 'Dùng đúng số tiền và nội dung bên dưới để quản lý đối soát nhanh hơn.'
        : 'Thông tin được lưu cùng hóa đơn và không thay đổi theo cấu hình hiện tại.' }}
    </p>

    <p data-copy-status class="sr-only" role="status" aria-live="polite">{{ copyStatus }}</p>

    <div
      v-if="mode === 'outstanding'"
      class="mt-4 flex min-w-0 items-center justify-between gap-2 border-y border-portal-border py-3"
    >
      <div class="min-w-0">
        <p class="portal-type-caption text-portal-body">Số tiền cần chuyển</p>
        <p class="portal-money portal-type-display mt-0.5 break-words text-portal-title">
          <span>{{ formatCurrencyNumber(amount) }}</span><span class="portal-money-unit">₫</span>
        </p>
      </div>
      <PortalButton
        variant="ghost"
        size="md"
        icon-only
        aria-label="Sao chép số tiền"
        class="shrink-0"
        @click="copyValue('amount', amountDigits)"
      >
        <IconCheckSmall v-if="copied === 'amount'" class="size-4" aria-hidden="true" />
        <IconCopy v-else class="size-4" aria-hidden="true" />
      </PortalButton>
    </div>

    <div
      class="mt-4 grid min-w-0 gap-5"
      :class="mode === 'outstanding' ? 'sm:grid-cols-[minmax(0,1fr)_13rem] sm:items-start' : ''"
    >
      <dl class="min-w-0 divide-y divide-portal-border">
        <div class="grid min-w-0 gap-1 py-2.5 first:pt-0 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-3">
          <dt class="portal-type-caption text-portal-body">Ngân hàng</dt>
          <dd class="portal-type-body min-w-0 break-words font-medium text-portal-title">{{ profile.bankName }}</dd>
        </div>
        <div class="grid min-w-0 gap-1 py-2.5 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-3">
          <dt class="portal-type-caption text-portal-body">Chủ tài khoản</dt>
          <dd class="portal-type-body min-w-0 break-words font-medium text-portal-title">{{ profile.accountHolder }}</dd>
        </div>
        <div class="grid min-w-0 gap-1 py-2.5 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-3">
          <dt class="portal-type-caption text-portal-body">Số tài khoản</dt>
          <dd class="flex min-w-0 items-center justify-between gap-2">
            <span class="portal-money min-w-0 break-all text-base font-semibold text-portal-title" translate="no">
              {{ profile.accountNumber }}
            </span>
            <PortalButton
              v-if="mode === 'outstanding'"
              variant="ghost"
              size="md"
              icon-only
              aria-label="Sao chép số tài khoản"
              class="shrink-0"
              @click="copyValue('account', profile.accountNumber)"
            >
              <IconCheckSmall v-if="copied === 'account'" class="size-4" aria-hidden="true" />
              <IconCopy v-else class="size-4" aria-hidden="true" />
            </PortalButton>
          </dd>
        </div>
        <div class="grid min-w-0 gap-1 py-2.5 last:pb-0 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-3">
          <dt class="portal-type-caption text-portal-body">Nội dung</dt>
          <dd class="flex min-w-0 items-center justify-between gap-2">
            <span
              data-transfer-content
              class="min-w-0 break-all rounded-lg border border-portal-border bg-portal-surface-muted px-3 py-2 font-mono text-base font-semibold text-portal-title"
              translate="no"
            >{{ profile.transferContent }}</span>
            <PortalButton
              v-if="mode === 'outstanding'"
              variant="ghost"
              size="md"
              icon-only
              aria-label="Sao chép nội dung chuyển khoản"
              class="shrink-0"
              @click="copyValue('content', profile.transferContent)"
            >
              <IconCheckSmall v-if="copied === 'content'" class="size-4" aria-hidden="true" />
              <IconCopy v-else class="size-4" aria-hidden="true" />
            </PortalButton>
          </dd>
        </div>
      </dl>

      <figure v-if="mode === 'outstanding'" class="mx-auto w-52 max-w-full">
        <img
          v-if="qrAvailable"
          :src="profile.qrImageUrl ?? undefined"
          alt="Mã QR chuyển khoản"
          width="208"
          height="208"
          class="aspect-square w-full rounded-xl border border-portal-border bg-portal-surface object-contain p-2"
          @error="qrFailed = true"
        >
        <div
          v-else
          class="flex aspect-square w-full items-center justify-center rounded-xl border border-dashed border-portal-border bg-portal-surface-muted px-4 text-center portal-type-caption text-portal-body"
        >
          QR chưa khả dụng
        </div>
        <figcaption class="portal-type-caption mt-2 text-center text-portal-body">
          {{ qrAvailable ? 'Kiểm tra số tiền và nội dung trước khi chuyển.' : 'Dùng thông tin tài khoản bên cạnh.' }}
        </figcaption>
        <PortalButton
          v-if="qrAvailable"
          data-save-qr
          variant="secondary"
          size="sm"
          block
          class="mt-2"
          :loading="savingQr"
          @click="saveQr"
        >
          <IconDownload v-if="!savingQr" class="size-4" aria-hidden="true" />
          Lưu mã QR
        </PortalButton>
      </figure>
    </div>
  </PortalCard>

  <PortalCard v-else>
    <h2 class="portal-type-heading text-portal-title">Chưa có thông tin chuyển khoản</h2>
    <p class="portal-type-caption mt-1 leading-relaxed text-portal-body">
      Liên hệ quản lý để xác nhận tài khoản nhận tiền của hóa đơn này.
      <template v-if="mode === 'outstanding'">Bạn cũng có thể gửi Yêu cầu đối chiếu ở bên dưới.</template>
    </p>
  </PortalCard>
</template>
