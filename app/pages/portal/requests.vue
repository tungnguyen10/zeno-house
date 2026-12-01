<script setup lang="ts">
import { isPortalComposeQuery } from '~/utils/tenant-portal/chrome'
import {
  TENANT_DOCUMENT_MAX_BYTES,
  TENANT_DOCUMENT_MIME_TYPES,
} from '~/utils/validators/tenant-portal'
import type { TenantSupportRequest } from '~/types/tenant-portal'
import type { TenantSupportRequestInvoiceContext } from '~/types/tenant-support-requests'
import { tenantSupportRequestInvoiceQuerySchema } from '~/utils/validators/tenant-support-requests'
import { getApiErrorMessage } from '~/utils/api-error'
import { formatCurrencyNumber } from '~/utils/format/currency'
import { focusFirstInvalid } from '~/utils/dom/focus-first-invalid'

definePageMeta({
  layout: 'tenant',
  // Tab roots switch instantly: the most frequent navigation should never wait on motion.
  pageTransition: false,
})

const { setChrome } = usePortalChrome()
const route = useRoute()
const router = useRouter()
const REQUESTS_PATH = '/portal/requests'
const initialIntent = route.query.intent
const isProfileCorrection = ref(false)
const isPaymentReport = ref(false)
const { contract, status: housingStatus, error: housingError, refresh: refreshHousing } = usePortalContract()
const invoiceId = ref<string | null>(null)
const invoiceContext = shallowRef<TenantSupportRequestInvoiceContext | null>(null)
const invoiceContextLoading = ref(false)
const invoiceContextError = ref<string | null>(null)
let invoiceContextVersion = 0
let mounted = false
const canRouteRequest = computed(() => isPaymentReport.value
  ? Boolean(invoiceContext.value) && !invoiceContextLoading.value && !invoiceContextError.value
  : housingStatus.value === 'success' && Boolean(contract.value))

const { sessionKey, open, resolved, refresh, loadDetail, loadInvoiceContext, submit, submitting, progress, apiError } = usePortalRequests()
const toast = usePortalToast()

async function pullRefresh() {
  await refresh()
  return !open.error.value && !resolved.error.value
}

const requestGroups = computed(() => [
  { key: 'open', title: 'Đang xử lý', list: open, emptyCopy: 'Không có yêu cầu đang xử lý.', emptyHint: 'Khi cần hỗ trợ, hãy gửi yêu cầu mới.', errorTitle: 'Không tải được yêu cầu đang xử lý' },
  { key: 'resolved', title: 'Đã giải quyết', list: resolved, emptyCopy: '', emptyHint: '', errorTitle: 'Không tải được yêu cầu đã giải quyết' },
].map(({ list, ...group }) => ({
  ...group,
  items: list.items.value,
  pending: list.status.value === 'pending' && !list.items.value.length,
  failed: Boolean(list.error.value) && !list.items.value.length,
  hasMore: list.hasMore.value,
  loadingMore: list.loadingMore.value,
  loadMoreError: list.loadMoreError.value,
  loadMore: list.loadMore,
  refresh: list.refresh,
})).filter(group => group.key === 'open' || group.items.length > 0 || group.failed))

const mode = ref<'list' | 'create'>('list')
const attachmentInput = ref<HTMLInputElement | null>(null)
const formRef = ref<HTMLFormElement | null>(null)
const attachment = ref<File | null>(null)
const form = reactive({ title: '', description: '', transferAmount: '', transferTime: '' })
const formErrors = reactive({ title: '', description: '', transferAmount: '' })
const attachmentError = ref('')
const baseline = ref({ ...form })
const dirty = computed(() => mode.value === 'create' && (
  form.title !== baseline.value.title
  || form.description !== baseline.value.description
  || form.transferAmount !== baseline.value.transferAmount
  || form.transferTime !== baseline.value.transferTime
  || attachment.value !== null
  || submitting.value
))
const transferAmountDigits = computed(() => form.transferAmount.replace(/\D/g, '').replace(/^0+/, ''))

const REQUEST_TOPICS = ['Sự cố điện', 'Sự cố nước', 'Hỏng thiết bị', 'Internet / Wi-Fi', 'Vệ sinh', 'An ninh'] as const
const showTopics = computed(() => !isProfileCorrection.value && !isPaymentReport.value)

// A topic only fills an empty or topic-filled title, so it never overwrites the tenant's own words.
function pickTopic(topic: string) {
  if (submitting.value) return
  const current = form.title.trim()
  if (current && !(REQUEST_TOPICS as readonly string[]).includes(current)) return
  form.title = current === topic ? '' : topic
  formErrors.title = ''
  if (form.title) void nextTick(() => formRef.value?.querySelector<HTMLTextAreaElement>('textarea')?.focus())
}

function formatTransferTime(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  return match ? `${match[4]}:${match[5]} ${match[3]}/${match[2]}/${match[1]}` : value
}

// The request API stores one description; structured transfer facts are composed client-side.
function composedDescription(): string {
  const lines = [form.description.trim()]
  if (isPaymentReport.value && transferAmountDigits.value) {
    lines.push(`Số tiền đã chuyển: ${formatCurrencyNumber(Number(transferAmountDigits.value))} ₫`)
  }
  if (isPaymentReport.value && form.transferTime) lines.push(`Thời gian chuyển: ${formatTransferTime(form.transferTime)}`)
  return lines.filter(Boolean).join('\n')
}
const guard = usePortalUnsavedChanges(dirty)
onBeforeRouteLeave(guard.guardRouteLeave)
onBeforeRouteUpdate((to) => {
  if (mode.value !== 'create' || isPortalComposeQuery(to.query)) return true
  return guard.guardRouteLeave()
})
onMounted(() => window.addEventListener('beforeunload', guard.onBeforeUnload))
onMounted(() => {
  mounted = true
  if (isPaymentReport.value && invoiceId.value) {
    invoiceContextLoading.value = false
    void refreshInvoiceContext()
  }
})
onBeforeUnmount(() => {
  invoiceContextVersion++
  detailVersion++
  window.removeEventListener('beforeunload', guard.onBeforeUnload)
})

const selected = ref<TenantSupportRequest | null>(null)
const detailOpen = ref(false)
const detailLoading = ref(false)
const detailError = ref<string | null>(null)
let detailVersion = 0
watch(sessionKey, () => {
  invoiceContextVersion++
  invoiceId.value = null
  invoiceContext.value = null
  invoiceContextLoading.value = false
  invoiceContextError.value = null
  isPaymentReport.value = false
  isProfileCorrection.value = false
  detailVersion++
  detailLoading.value = false
  detailOpen.value = false
  selected.value = null
  detailError.value = null
  form.title = ''
  form.description = ''
  form.transferAmount = ''
  form.transferTime = ''
  baseline.value = { ...form }
  removeAttachment()
  mode.value = 'list'
  guard.keepEditing()
}, { flush: 'sync' })
const dateLabel = (value: string) => new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(value))

async function refreshDetail() {
  if (!selected.value || detailLoading.value) return
  const id = selected.value.id
  const version = ++detailVersion
  detailLoading.value = true
  detailError.value = null
  try {
    const request = await loadDetail(id)
    if (version === detailVersion && selected.value?.id === id && request) selected.value = request
  }
  catch (error) {
    if (version === detailVersion) detailError.value = getApiErrorMessage(error, 'Chưa tải được cập nhật mới. Hãy thử lại.')
  }
  finally { if (version === detailVersion) detailLoading.value = false }
}

function openDetail(request: TenantSupportRequest) {
  detailVersion++
  detailLoading.value = false
  selected.value = request
  detailOpen.value = true
  void refreshDetail()
}

watch(mode, (val) => {
  setChrome(val === 'create'
    ? { title: isProfileCorrection.value ? 'Yêu cầu chỉnh sửa hồ sơ' : isPaymentReport.value ? 'Đối chiếu thanh toán' : 'Yêu cầu mới', back: REQUESTS_PATH }
    : { title: 'Hỗ trợ', back: null },
  )
}, { immediate: true })

function openCreate(intent?: unknown) {
  invoiceContextVersion++
  invoiceContext.value = null
  invoiceContextLoading.value = false
  invoiceContextError.value = null
  invoiceId.value = null
  apiError.value = null
  isProfileCorrection.value = intent === 'profile-correction'
  isPaymentReport.value = intent === 'payment-report'
  form.title = isProfileCorrection.value ? 'Yêu cầu chỉnh sửa hồ sơ' : isPaymentReport.value ? 'Yêu cầu đối chiếu thanh toán' : ''
  form.description = isPaymentReport.value ? 'Nhờ ban quản lý kiểm tra thanh toán cho hóa đơn được chọn.' : ''
  form.transferAmount = ''
  form.transferTime = ''
  baseline.value = { ...form }
  formErrors.title = ''
  formErrors.description = ''
  formErrors.transferAmount = ''
  attachment.value = null
  attachmentError.value = ''
  if (attachmentInput.value) attachmentInput.value.value = ''
  mode.value = 'create'
  if (isPaymentReport.value) {
    const parsed = tenantSupportRequestInvoiceQuerySchema.safeParse({ invoiceId: route.query.invoiceId })
    if (!parsed.success) invoiceContextError.value = 'Chọn lại hóa đơn từ danh sách để gửi yêu cầu đúng nơi tiếp nhận.'
    else {
      invoiceId.value = parsed.data.invoiceId
      // Keep SSR and the first client render identical. Imperative apiFetch
      // uses the browser session; it must not run without forwarded SSR cookies.
      if (mounted) void refreshInvoiceContext()
      else invoiceContextLoading.value = true
    }
  }
}

async function refreshInvoiceContext() {
  if (!invoiceId.value || invoiceContextLoading.value) return
  const id = invoiceId.value
  const key = sessionKey.value
  const version = ++invoiceContextVersion
  invoiceContextLoading.value = true
  invoiceContextError.value = null
  try {
    const context = await loadInvoiceContext(id)
    if (version !== invoiceContextVersion || key !== sessionKey.value || mode.value !== 'create') return
    if (!context || context.invoiceId !== id) throw new Error('Invoice context unavailable')
    invoiceContext.value = context
  }
  catch (error) {
    if (version === invoiceContextVersion && key === sessionKey.value) {
      invoiceContextError.value = getApiErrorMessage(error, 'Không tải được hóa đơn. Hãy thử lại.')
    }
  }
  finally { if (version === invoiceContextVersion) invoiceContextLoading.value = false }
}

function recoverInvoiceContext() {
  if (invoiceId.value) return refreshInvoiceContext()
  return navigateTo('/portal/invoices')
}

function closeCreate() {
  invoiceContextVersion++
  invoiceContextLoading.value = false
  mode.value = 'list'
}

function startCompose() {
  return router.push({ query: { compose: '1' } })
}

// Prefer popping the compose entry so history stays [list]; otherwise replace it.
function leaveCompose() {
  const previous = import.meta.client ? (window.history.state as { back?: unknown } | null)?.back : null
  if (previous === REQUESTS_PATH) {
    router.back()
    return
  }
  return router.replace({ path: REQUESTS_PATH })
}

async function cancelCreate() {
  if (submitting.value) return
  await leaveCompose()
}

watch(() => isPortalComposeQuery(route.query), (open, wasOpen) => {
  if (!open && mode.value === 'create') closeCreate()
  else if (open && !wasOpen && mode.value === 'list') openCreate(route.query.intent)
})

// Consume only the literal intent once; query updates must not reset an in-progress form.
if (initialIntent === 'profile-correction' || initialIntent === 'payment-report') openCreate(initialIntent)
else if (route.query.compose === '1') openCreate()

function onAttachmentChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  attachmentError.value = ''
  if (!file) { attachment.value = null; return }
  if (!TENANT_DOCUMENT_MIME_TYPES.includes(file.type as (typeof TENANT_DOCUMENT_MIME_TYPES)[number])) {
    attachment.value = null
    attachmentError.value = 'Tệp phải là ảnh JPEG, PNG, WebP hoặc PDF.'
    return
  }
  if (file.size > TENANT_DOCUMENT_MAX_BYTES) {
    attachment.value = null
    attachmentError.value = 'Tệp không được vượt quá 5MB.'
    return
  }
  attachment.value = file
}

function removeAttachment() {
  attachment.value = null
  attachmentError.value = ''
  if (attachmentInput.value) attachmentInput.value.value = ''
}

async function onSubmit() {
  if (!canRouteRequest.value || submitting.value) return
  formErrors.title = form.title.trim() ? '' : 'Vui lòng nhập tiêu đề.'
  formErrors.description = form.description.trim() ? '' : 'Vui lòng mô tả yêu cầu.'
  formErrors.transferAmount = ''
  if (
    isPaymentReport.value
    && !transferAmountDigits.value
    && !form.transferTime
    && form.description.trim() === baseline.value.description.trim()
    && !attachment.value
  ) {
    formErrors.transferAmount = 'Bổ sung số tiền, thời gian chuyển hoặc chọn minh chứng để ban quản lý đối chiếu.'
  }
  if (formErrors.title || formErrors.description || formErrors.transferAmount || attachmentError.value) {
    await focusFirstInvalid(formRef.value)
    return
  }

  const version = invoiceContextVersion
  const key = sessionKey.value
  const ok = await submit({
    title: form.title.trim(),
    description: composedDescription(),
    ...(isPaymentReport.value && invoiceContext.value ? { invoiceId: invoiceContext.value.invoiceId } : {}),
    attachment: attachment.value ?? undefined,
  })
  if (version !== invoiceContextVersion || key !== sessionKey.value || mode.value !== 'create') return
  if (ok) {
    mode.value = 'list'
    void leaveCompose()
    toast.success(isProfileCorrection.value
      ? 'Đã gửi yêu cầu, thông tin hồ sơ chưa thay đổi'
      : isPaymentReport.value ? 'Đã gửi yêu cầu đối chiếu. Số dư hóa đơn chưa thay đổi.'
      : 'Đã gửi yêu cầu.')
  }
  else {
    toast.error(apiError.value ?? 'Không gửi được yêu cầu. Vui lòng thử lại.')
  }
}
</script>

<template>
  <div>
    <!-- List mode -->
    <PortalPullToRefresh v-if="mode === 'list'" :on-refresh="pullRefresh">
      <div class="space-y-6 px-4 py-5 lg:px-8 lg:py-8">
        <div class="flex min-h-11 items-center justify-between gap-3">
          <p class="portal-type-body min-w-0 text-portal-body">Gửi yêu cầu cho ban quản lý và theo dõi phản hồi tại đây.</p>
          <PortalButton data-create-request size="sm" class="shrink-0" @click="startCompose">
            <IconPlus class="size-4" aria-hidden="true" />
            Tạo yêu cầu
          </PortalButton>
        </div>

        <section
          v-for="group in requestGroups"
          :key="group.key"
          :data-request-group="group.key"
          :aria-labelledby="`request-group-${group.key}`"
          class="space-y-3"
        >
          <h2 :id="`request-group-${group.key}`" class="portal-type-heading px-1 text-portal-title">{{ group.title }}</h2>

          <PortalCard v-if="group.pending" :padded="false" class="overflow-hidden" aria-busy="true">
            <p class="sr-only" role="status">Đang tải yêu cầu…</p>
            <div v-for="n in 3" :key="n" data-request-skeleton class="space-y-2 border-b border-portal-border px-4 py-4 last:border-b-0 md:px-5">
              <PortalSkeleton class="h-5 w-24 rounded-full" />
              <PortalSkeleton class="h-4 w-2/3 rounded-md" />
              <PortalSkeleton class="h-3 w-1/3 rounded-md" />
            </div>
          </PortalCard>

          <PortalCard v-else-if="group.failed">
            <PortalEmptyState
              tone="error"
              :title="group.errorTitle"
              description="Đã xảy ra lỗi khi tải danh sách yêu cầu."
              action-label="Thử lại"
              @action="group.refresh"
            />
          </PortalCard>

          <PortalCard v-else-if="!group.items.length" class="flex items-center gap-3">
            <span aria-hidden="true" class="flex size-11 shrink-0 items-center justify-center rounded-full bg-portal-accent-soft text-portal-accent">
              <IconMessageCircle class="size-5" />
            </span>
            <div class="min-w-0">
              <p class="portal-type-body font-semibold text-portal-title">{{ group.emptyCopy }}</p>
              <p v-if="group.emptyHint" class="portal-type-caption mt-0.5 text-portal-body">{{ group.emptyHint }}</p>
            </div>
          </PortalCard>

          <PortalCard v-else :padded="false" class="overflow-hidden">
            <ul>
              <li v-for="request in group.items" :key="request.id" class="border-b border-portal-border last:border-b-0">
                <button
                  type="button"
                  :data-request-row="request.id"
                  class="group flex w-full items-center gap-3 px-4 py-4 text-left transition-colors [@media(hover:hover)]:hover:bg-portal-surface-muted active:bg-portal-surface-muted focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-portal-accent motion-reduce:transition-none md:px-5"
                  @click="openDetail(request)"
                >
                  <span class="min-w-0 flex-1">
                    <span class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <PortalStatusBadge :status="request.status" />
                      <span class="portal-type-caption text-portal-body">{{ dateLabel(request.createdAt) }}</span>
                    </span>
                    <span class="portal-type-body mt-2 line-clamp-2 block break-words font-semibold text-portal-title">{{ request.title }}</span>
                    <span v-if="request.invoiceCode || request.publicResponse" class="portal-type-caption mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-portal-body">
                      <span v-if="request.invoiceCode" class="break-words">Hóa đơn {{ request.invoiceCode }}</span>
                      <span v-if="request.publicResponse" class="inline-flex items-center gap-1 font-semibold text-portal-accent">
                        <IconMessageCircle class="size-3.5" aria-hidden="true" />Đã phản hồi
                      </span>
                    </span>
                  </span>
                  <IconChevronRight class="size-4 shrink-0 text-portal-muted transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
                </button>
              </li>
            </ul>
          </PortalCard>
          <div v-if="group.items.length && (group.hasMore || group.loadMoreError)" class="space-y-3">
            <p v-if="group.loadMoreError" role="alert" class="portal-type-body text-portal-danger-ink">{{ group.loadMoreError }}</p>
            <PortalButton variant="secondary" block :loading="group.loadingMore" @click="group.loadMore">Xem yêu cầu cũ hơn</PortalButton>
          </div>
        </section>
      </div>
    </PortalPullToRefresh>

    <!-- Create mode -->
    <div v-else>
      <div v-if="isPaymentReport && invoiceContextLoading && !invoiceContext" class="mx-auto max-w-2xl px-4 py-5 lg:px-8 lg:py-8" role="status" aria-label="Đang xác định hóa đơn và nơi tiếp nhận">
        <PortalSkeleton variant="card" />
      </div>
      <div v-else-if="isPaymentReport && invoiceContextError" class="mx-auto max-w-2xl px-4 py-5 lg:px-8 lg:py-8">
        <PortalEmptyState
          tone="error"
          title="Chưa xác định được hóa đơn"
          :description="invoiceContextError"
          :action-label="invoiceId ? 'Thử lại' : 'Chọn lại hóa đơn'"
          @action="recoverInvoiceContext"
        />
        <PortalButton variant="secondary" block class="mt-4" @click="cancelCreate">Quay lại yêu cầu</PortalButton>
      </div>
      <div v-else-if="!isPaymentReport && !contract && (housingStatus === 'pending' || housingStatus === 'idle')" class="mx-auto max-w-2xl px-4 py-5 lg:px-8 lg:py-8" role="status" aria-label="Đang xác định nơi tiếp nhận">
        <PortalSkeleton variant="card" />
      </div>
      <PortalEmptyState
        v-else-if="!isPaymentReport && housingError"
        tone="error"
        title="Không xác định được nơi tiếp nhận"
        description="Hãy kiểm tra kết nối và thử lại trước khi gửi yêu cầu."
        action-label="Thử lại"
        @action="refreshHousing"
      />
      <PortalEmptyState
        v-else-if="!isPaymentReport && !contract"
        title="Chưa có nơi tiếp nhận"
        description="Hồ sơ chưa gắn với phòng đang thuê nên chưa gửi được yêu cầu trong ứng dụng. Vui lòng liên hệ trực tiếp ban quản lý."
        action-label="Quay lại yêu cầu"
        @action="cancelCreate"
      />
      <form v-else ref="formRef" class="mx-auto w-full max-w-2xl space-y-5 px-4 py-5 lg:px-8 lg:py-8" novalidate @submit.prevent="onSubmit">
      <p v-if="isProfileCorrection" class="px-1 portal-type-body text-portal-body">
        Mô tả thông tin cần chỉnh sửa. Thông tin hồ sơ chỉ thay đổi sau khi ban quản lý đối chiếu và cập nhật.
      </p>
      <p v-else-if="isPaymentReport" class="px-1 portal-type-body text-portal-body">Yêu cầu này không tự xác nhận thanh toán; số dư chỉ cập nhật sau khi ban quản lý kiểm tra và ghi nhận.</p>
      <PortalCard v-if="isPaymentReport && invoiceContext" aria-label="Hóa đơn đối chiếu" class="flex items-center gap-3">
        <span aria-hidden="true" class="flex size-10 shrink-0 items-center justify-center rounded-full bg-portal-accent-soft text-portal-accent">
          <IconReceipt class="size-5" />
        </span>
        <div class="min-w-0">
          <p class="portal-type-caption text-portal-body">Hóa đơn đối chiếu</p>
          <p class="portal-type-label break-words text-portal-title">{{ invoiceContext.invoiceCode }}</p>
          <p class="portal-type-caption break-words text-portal-body">Nơi tiếp nhận: {{ invoiceContext.buildingName || 'Ban quản lý của hóa đơn' }}<span v-if="invoiceContext.roomNumber"> · Phòng {{ invoiceContext.roomNumber }}</span></p>
        </div>
      </PortalCard>
      <PortalCard class="space-y-4" aria-label="Thông tin yêu cầu">
          <div v-if="showTopics" data-request-topics>
            <p id="request-topics-label" class="text-sm font-medium text-portal-title">Chủ đề</p>
            <div role="group" aria-labelledby="request-topics-label" class="no-scrollbar -mx-4 mt-1.5 flex gap-2 overflow-x-auto px-4 pb-0.5">
              <button
                v-for="topic in REQUEST_TOPICS"
                :key="topic"
                type="button"
                :aria-pressed="form.title.trim() === topic"
                :disabled="submitting"
                class="min-h-11 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent disabled:opacity-50 motion-reduce:transition-none"
                :class="form.title.trim() === topic
                  ? 'border-portal-accent bg-portal-accent-soft text-portal-accent'
                  : 'border-portal-border-control text-portal-body [@media(hover:hover)]:hover:bg-portal-surface-muted'"
                @click="pickTopic(topic)"
              >
                {{ topic }}
              </button>
            </div>
          </div>
          <PortalInput
            v-model="form.title"
            label="Tiêu đề"
            placeholder="Ví dụ: Vòi nước bị rò rỉ"
            :error="formErrors.title"
            :readonly="isProfileCorrection || isPaymentReport"
            :maxlength="200"
            :disabled="submitting"
            required
          />
          <template v-if="isPaymentReport">
            <PortalInput
              v-model="form.transferAmount"
              label="Số tiền đã chuyển"
              inputmode="numeric"
              autocomplete="off"
              hint="Nhập đúng số tiền trong lệnh chuyển, ví dụ 1500000."
              :maxlength="20"
              :error="formErrors.transferAmount"
              :disabled="submitting"
            />
            <PortalInput
              v-model="form.transferTime"
              label="Thời gian chuyển"
              type="datetime-local"
              :disabled="submitting"
            />
          </template>
          <PortalInput
            v-model="form.description"
            textarea
            label="Mô tả"
            :rows="4"
            :maxlength="5000"
            placeholder="Mô tả chi tiết vấn đề của bạn"
            :error="formErrors.description"
            :disabled="submitting"
            required
          />

        <div data-attachment-field>
          <p class="flex items-baseline justify-between gap-3">
            <span class="text-sm font-medium text-portal-title">Tệp đính kèm</span>
            <span class="portal-type-caption text-portal-body">Không bắt buộc</span>
          </p>
          <label
            class="mt-1.5 flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-portal-border-control px-3 py-2.5 transition-colors [@media(hover:hover)]:hover:bg-portal-surface-muted focus-within:ring-2 focus-within:ring-portal-accent motion-reduce:transition-none"
            :class="attachmentError
              ? 'border-portal-danger text-portal-danger-ink focus-within:ring-portal-danger-ink'
              : 'focus-within:border-portal-accent'"
          >
            <span aria-hidden="true" class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-portal-accent-soft text-portal-accent">
              <IconDocumentText class="size-5" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate portal-type-body font-medium text-portal-title">{{ attachment?.name ?? 'Thêm ảnh hoặc PDF' }}</span>
              <span class="block portal-type-caption text-portal-body">JPEG, PNG, WebP hoặc PDF · tối đa 5MB</span>
            </span>
            <input
              ref="attachmentInput"
              type="file"
              :disabled="submitting"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              class="sr-only"
              :aria-invalid="attachmentError ? 'true' : undefined"
              :aria-describedby="attachmentError ? 'request-attachment-error' : undefined"
              @change="onAttachmentChange"
            >
          </label>
          <p v-if="isProfileCorrection && !attachmentError" class="portal-type-caption mt-2 text-portal-body">Giấy tờ hai mặt có thể gộp thành một tệp PDF.</p>
          <p v-if="attachmentError" id="request-attachment-error" class="portal-type-caption mt-2 text-portal-danger-ink">
            {{ attachmentError }}
          </p>
          <PortalButton v-if="(attachment || attachmentError) && !submitting" variant="ghost" size="sm" class="mt-2" @click="removeAttachment">Bỏ tệp đã chọn</PortalButton>
          <div v-if="submitting && attachment" class="mt-3 space-y-1" role="status" aria-live="polite">
            <progress class="portal-progress" :value="progress" max="100" aria-label="Tiến độ tải tệp đính kèm">{{ progress }}%</progress>
            <p class="portal-type-caption text-portal-body">{{ progress < 100 ? `Đang tải tệp ${progress}%` : 'Đã tải tệp, đang gửi yêu cầu…' }}</p>
          </div>
        </div>
      </PortalCard>

      <p v-if="apiError" role="alert" class="rounded-xl border border-portal-danger/25 bg-portal-danger/5 px-4 py-3 portal-type-body text-portal-danger-ink">
        {{ apiError }}
      </p>
      <div class="flex gap-3">
        <PortalButton variant="secondary" block :disabled="submitting" @click="cancelCreate">Hủy</PortalButton>
        <PortalButton type="submit" block :loading="submitting" :disabled="!canRouteRequest">Gửi yêu cầu</PortalButton>
      </div>
      </form>
    </div>
    <PortalBottomSheet v-model="detailOpen" title="Chi tiết yêu cầu">
      <article v-if="selected" class="space-y-5 pb-2">
        <div class="space-y-2">
          <PortalStatusBadge :status="selected.status" />
          <h3 class="portal-type-heading break-words text-portal-title">{{ selected.title }}</h3>
          <dl class="space-y-1 portal-type-caption text-portal-body">
            <div><dt class="inline">Đã gửi: </dt><dd class="inline">{{ dateLabel(selected.createdAt) }}</dd></div>
            <div><dt class="inline">Cập nhật: </dt><dd class="inline">{{ dateLabel(selected.updatedAt) }}</dd></div>
            <div v-if="selected.invoiceId" class="break-words"><dt class="inline">Hóa đơn: </dt><dd class="inline">{{ selected.invoiceCode || 'Hóa đơn đã liên kết' }}</dd></div>
          </dl>
        </div>
        <section class="space-y-2" aria-label="Nội dung đã gửi">
          <h3 class="portal-type-label text-portal-title">Nội dung đã gửi</h3>
          <p class="whitespace-pre-wrap break-words portal-type-body text-portal-body">{{ selected.description }}</p>
        </section>
        <section class="space-y-2 border-t border-portal-border pt-4" aria-label="Phản hồi của ban quản lý">
          <h3 class="portal-type-label text-portal-title">Phản hồi của ban quản lý</h3>
          <template v-if="selected.publicResponse">
            <p class="whitespace-pre-wrap break-words portal-type-body text-portal-title">{{ selected.publicResponse }}</p>
            <p v-if="selected.respondedAt" class="portal-type-caption text-portal-body">{{ dateLabel(selected.respondedAt) }}</p>
          </template>
          <p v-else class="portal-type-body text-portal-body">Chưa có phản hồi. Bạn có thể quay lại đây để xem cập nhật.</p>
        </section>
        <a v-if="selected.attachmentSignedUrl" :href="selected.attachmentSignedUrl" target="_blank" rel="noopener noreferrer" class="inline-flex min-h-11 items-center gap-2 rounded-xl portal-type-label text-portal-accent underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent"><IconDocumentText class="h-4 w-4 shrink-0" aria-hidden="true" />Mở tệp đính kèm</a>
        <p v-else-if="selected.attachmentUnavailable" class="portal-type-body text-portal-body">Chưa mở được tệp đính kèm. Thử tải lại cập nhật; nội dung yêu cầu vẫn được lưu.</p>
        <p v-if="detailError" role="alert" class="portal-type-body text-portal-danger-ink">{{ detailError }}</p>
        <PortalButton variant="secondary" block :loading="detailLoading" @click="refreshDetail">Tải lại cập nhật</PortalButton>
      </article>
    </PortalBottomSheet>
    <PortalBottomSheet :model-value="guard.discardOpen.value" :title="submitting ? 'Rời trang khi đang gửi?' : 'Bỏ yêu cầu đang soạn?'" @update:model-value="guard.onDiscardSheetUpdate">
      <p v-if="submitting" class="portal-type-body text-portal-body">Yêu cầu đang được gửi. Rời trang không hủy yêu cầu đã được tiếp nhận. Khi quay lại, kiểm tra danh sách trước khi gửi lại.</p>
      <p v-else class="portal-type-body text-portal-body">Nội dung và tệp đang chọn chưa được gửi. Rời trang sẽ bỏ bản nháp này.</p>
      <div data-confirm-actions class="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <PortalButton block data-autofocus @click="guard.keepEditing">Tiếp tục soạn</PortalButton>
        <PortalButton variant="secondary" block class="!text-portal-danger-ink" @click="guard.discardChanges">{{ submitting ? 'Rời trang' : 'Bỏ bản nháp' }}</PortalButton>
      </div>
    </PortalBottomSheet>
  </div>
</template>
