<script setup lang="ts">

import type { ContractRenewInput } from '~/utils/validators/contract-renewals'
import type { ContractWithDetails } from '~/types/contracts'
import type { ApiSuccess } from '~/types/api'
import clsx from 'clsx'
import { contractPath } from '~/utils/routes/operational'
import { getApiErrorCode, getApiErrorDetails, getApiErrorMessage } from '~/utils/api-error'
import { isUuid } from '~/utils/format/slug'
import { sectionFromHash } from '~/utils/contracts/section-hash'

definePageMeta({ title: 'Chi tiết hợp đồng' })

const route = useRoute()
const authStore = useAuthStore()
const toast = useToast()
const id = route.params.code as string

// Redirect UUID-based URLs to code-based canonical URL
if (isUuid(id)) {
  const { data: redirectData } = await useFetch<ApiSuccess<ContractWithDetails>>(`/api/contracts/${id}`)
  if (redirectData.value?.data) {
    await navigateTo(contractPath(redirectData.value.data), { replace: true })
  }
}

const { contract, isLoading, error, refresh: refreshContract } = useContractDetail(id)
const handoverLocked = ref<boolean | null>(null)
const handoverRevision = ref(0)
const checkout = useContractCheckout(id)
const { bundle: checkoutBundle, isLoading: checkoutLoading, error: checkoutError } = checkout

// Checkout section is noise on a freshly-signed active contract; only surface it once the
// contract is actually ending (or the user explicitly asks for an early checkout).
const CHECKOUT_VISIBILITY_WINDOW_DAYS = 60
const forceShowCheckout = ref(false)
const checkoutSectionVisible = computed(() => {
  if (!contract.value) return false
  if (contract.value.status !== 'active') return true
  if (forceShowCheckout.value) return true
  const daysRemaining = Math.ceil((new Date(contract.value.endDate).getTime() - Date.now()) / (24 * 60 * 60 * 1000))
  return daysRemaining <= CHECKOUT_VISIBILITY_WINDOW_DAYS
})

async function beginCheckout() {
  forceShowCheckout.value = true
  if (checkoutLoading.value || checkoutError.value) {
    await checkout.refresh()
    if (checkoutError.value) { toast.error(checkoutError.value); return }
  }
  if (!checkoutBundle.value?.enabled) { toast.error('Luồng trả phòng chưa sẵn sàng trên máy chủ. Vui lòng liên hệ quản trị viên.'); return }
  await navigateTo({ hash: '#checkout' })
  await nextTick()
  const section = document.getElementById('checkout')
  section?.scrollIntoView({ block: 'start' })
  section?.focus({ preventScroll: true })
}

// Mobile large-title collapse: fades into the persistent app header once scrolled past.
const titleSentinel = ref<HTMLElement | null>(null)
const isTitleCollapsed = ref(false)
useIntersectionObserver(titleSentinel, ([entry]) => {
  isTitleCollapsed.value = !!entry && !entry.isIntersecting
})
const headerTitle = useAppHeaderTitle()
const compactTitle = computed(() => (isTitleCollapsed.value && contract.value ? contract.value.contractCode : null))
watchEffect(() => {
  headerTitle.value = compactTitle.value
})
onBeforeUnmount(() => {
  // A newer page can claim this slot before this instance unmounts during a
  // page transition — only clear it if it's still ours.
  if (headerTitle.value === compactTitle.value) headerTitle.value = null
})

const { payments, isLoading: paymentsLoading, addPayment, updatePayment, removePayment } = useContractPayments(id)
const { renewals, isLoading: renewalsLoading, renew } = useContractRenewals(id)
const { occupants, isLoading: occupantsLoading, error: occupantsError, addOccupant, moveOut, removeOccupant } = useContractOccupants(id)
const { services: contractServices, isLoading: servicesLoading, error: servicesError, updateService: updateContractService, removeService: removeContractService } = useContractServices(id)
const {
  amendments,
  isLoading: amendmentsLoading,
  error: amendmentsError,
  refresh: refreshAmendments,
  create: createAmendment,
  update: updateAmendment,
  remove: removeAmendment,
  publish: publishAmendmentRequest,
  cancel: cancelAmendment,
} = useContractAmendments(id)

async function publishAmendment(amendmentId: string, expectedUpdatedAt: string) {
  const amendment = await publishAmendmentRequest(amendmentId, { expected_updated_at: expectedUpdatedAt })
  await refreshContract()
  return amendment
}

// The primary tenant has no contract_occupants row, so count them explicitly.
const activeOccupantCount = computed(
  () => occupants.value.filter(o => !o.moveOutDate && o.role === 'roommate').length + 1,
)
// Held deposit is unknown until the checkout bundle loads; contract.deposit is only the agreed amount.
const depositHeld = computed(() => {
  const bundle = checkoutBundle.value
  if (!bundle) return undefined
  return bundle.enabled ? bundle.depositHeld : (contract.value?.deposit ?? 0)
})
const depositReceiptKeys = computed(() => {
  const bundle = checkoutBundle.value
  return !checkoutLoading.value && !checkoutError.value && bundle?.enabled
    ? { agreed: bundle.depositAgreed, received: bundle.depositReceived }
    : { agreed: undefined, received: undefined }
})
watch(payments, () => { if (checkoutBundle.value?.enabled) checkout.refresh() })

const showRenewalForm = ref(false)
const isRenewing = ref(false)
const renewalApiError = ref<string | null>(null)

async function handleRenew(input: ContractRenewInput) {
  if (isRenewing.value) return
  isRenewing.value = true
  renewalApiError.value = null
  try {
    const renewal = await renew(input)
    showRenewalForm.value = false
    // If new contract was created, navigate to it
    if (renewal.newContractId) {
      await navigateTo(`/dashboard/contracts/${renewal.newContractId}`)
    } else {
      await Promise.all([refreshContract(), refreshAmendments()])
    }
  } catch (err: unknown) {
    renewalApiError.value = getApiErrorMessage(err, 'Không thể gia hạn hợp đồng. Vui lòng thử lại.')
  } finally {
    isRenewing.value = false
  }
}

const showDeleteModal = ref(false)
const isDeleting = ref(false)
const deleteConflict = ref<Record<string, unknown> | null>(null)

const deletingServiceId = ref<string | null>(null)
const isDeletingService = ref(false)
const deleteServiceReason = ref('')

const conflictItems = computed(() => {
  const details = deleteConflict.value
  if (!details) return []
  const items: string[] = []
  if (details.reason === 'ACTIVE_CONTRACT') items.push('Hợp đồng đang hiệu lực')
  if (Number(details.issuedBillingPeriods ?? 0) > 0) items.push(`${details.issuedBillingPeriods} kỳ hoá đơn đã phát hành`)
  if (Number(details.paidPayments ?? 0) > 0) items.push(`${details.paidPayments} khoản thanh toán đã thu`)
  if (Number(details.nonHandoverMeterReadings ?? 0) > 0) items.push(`${details.nonHandoverMeterReadings} chỉ số ngoài bàn giao`)
  if (Number(details.publishedAmendments ?? 0) > 0) items.push(`${details.publishedAmendments} phụ lục đã ban hành`)
  return items
})

async function confirmDelete() {
  isDeleting.value = true
  deleteConflict.value = null
  try {
    await apiFetch(`/api/contracts/${id}`, {
      method: 'DELETE',
    })
    await navigateTo('/dashboard/contracts')
  }
  catch (err: unknown) {
    if (getApiErrorCode(err) === 'CONFLICT') {
      deleteConflict.value = getApiErrorDetails<Record<string, unknown>>(err) ?? {}
      showDeleteModal.value = false
      return
    }
    toast.error(getApiErrorMessage(err, 'Không thể xoá hợp đồng. Vui lòng thử lại.'))
  }
  finally {
    isDeleting.value = false
    if (!deleteConflict.value) showDeleteModal.value = false
  }
}

async function handleDeleteService() {
  if (!deletingServiceId.value || !deleteServiceReason.value.trim()) return
  isDeletingService.value = true
  try {
    await removeContractService(deletingServiceId.value, deleteServiceReason.value.trim())
    deletingServiceId.value = null
    deleteServiceReason.value = ''
  }
  catch {
    toast.error('Không thể xoá dịch vụ. Vui lòng thử lại.')
  }
  finally {
    isDeletingService.value = false
  }
}

watchEffect(() => {
  if (error.value?.statusCode === 404) navigateTo('/dashboard/contracts')
})

// Scroll-spy for the in-page anchor nav: tracks which section the user has scrolled past so the
// mobile segmented-pill skin can highlight it (desktop keeps the plain underline-free look).
// IntersectionObserver's visibility window is unreliable for short sections (they can pass through
// the window entirely between two callbacks), so this walks section positions directly instead.
const sectionIds = ['overview', 'documents', 'amendments', 'occupants', 'payments', 'services', 'meter-readings', 'handover', 'checkout', 'history']
const activeSection = ref(sectionIds[0])

// Deep links such as #payments land on the section once, after the contract has rendered.
const stopInitialScroll = watch(contract, async (value) => {
  if (!value) return
  stopInitialScroll()
  const section = sectionFromHash(route.hash, sectionIds)
  if (!section) return
  await nextTick()
  document.getElementById(section)?.scrollIntoView({ block: 'start' })
}, { immediate: true })
const SCROLLSPY_OFFSET = 140
let scrollContainer: HTMLElement | null = null

function updateActiveSection() {
  let current = sectionIds[0]
  for (const sectionId of sectionIds) {
    const el = document.getElementById(sectionId)
    if (el && el.getBoundingClientRect().top - SCROLLSPY_OFFSET <= 0) current = sectionId
  }
  activeSection.value = current
}

onMounted(() => {
  scrollContainer = document.querySelector('main')
  scrollContainer?.addEventListener('scroll', updateActiveSection, { passive: true })
  updateActiveSection()
})
onBeforeUnmount(() => scrollContainer?.removeEventListener('scroll', updateActiveSection))

function sectionLinkClass(sectionId: string) {
  const active = activeSection.value === sectionId
  return clsx(
    'shrink-0 rounded-full px-3 py-1.5 transition-colors hover:bg-ui-hover hover:text-ui-primary lg:rounded-md lg:font-normal',
    active
      ? 'bg-ui-surface text-ui-primary shadow-sm lg:bg-transparent lg:text-ui-muted lg:shadow-none'
      : 'text-ui-muted',
  )
}
</script>

<template>
  <div>
    <!-- Loading -->
    <div v-if="isLoading" class="space-y-4">
      <UiSkeleton class="h-8 w-64 rounded-lg" />
      <UiSkeleton class="h-48 rounded-xl" />
    </div>

    <!-- Error -->
    <UiAlert v-else-if="error && error.statusCode !== 404" severity="danger">
      Không thể tải thông tin hợp đồng.
    </UiAlert>

    <!-- Detail -->
    <template v-else-if="contract">
      <UiPageHeader
        title="Chi tiết hợp đồng"
        :back-to="'/dashboard/contracts'"
        back-label="Danh sách hợp đồng"
      >
        <div ref="titleSentinel" aria-hidden="true" />
      </UiPageHeader>

      <ContractDetailHero
        :contract="contract"
        :deposit-held="checkoutLoading || checkoutError ? undefined : depositHeld"
        :deposit-agreed="depositReceiptKeys.agreed"
        :deposit-received="depositReceiptKeys.received"
        :can-manage="authStore.can('contracts.update')"
        @edit="navigateTo(`${contractPath(contract)}/edit`)"
        @renew="showRenewalForm = !showRenewalForm"
        @terminate="beginCheckout"
        @delete="showDeleteModal = true"
      />

      <UiAlert v-if="deleteConflict" severity="danger" class="mt-4">
        <div class="space-y-3">
          <div>
            <p class="text-sm font-medium text-ui-primary">Chưa thể xoá hợp đồng</p>
            <ul class="mt-2 space-y-1 text-sm text-ui-muted">
              <li v-for="item in conflictItems" :key="item">- {{ item }}</li>
            </ul>
          </div>
          <div class="flex flex-wrap gap-2">
            <UiButton v-if="deleteConflict.reason === 'ACTIVE_CONTRACT'" size="sm" variant="secondary" @click="beginCheckout">
              Mở bàn giao
            </UiButton>
            <UiButton size="sm" variant="secondary" @click="deleteConflict = null">
              Đã hiểu
            </UiButton>
          </div>
        </div>
      </UiAlert>

      <nav class="sticky top-0 z-20 mt-4 overflow-x-auto bg-ui-canvas py-2 lg:top-16">
        <div class="flex min-w-max gap-1 rounded-full bg-ui-chrome p-1 text-sm lg:gap-2 lg:rounded-none lg:bg-transparent lg:p-0">
          <a href="#overview" :class="sectionLinkClass('overview')">Tổng quan</a>
          <a href="#documents" :class="sectionLinkClass('documents')">Tài liệu</a>
          <a href="#amendments" :class="sectionLinkClass('amendments')">Phụ lục</a>
          <a href="#occupants" :class="sectionLinkClass('occupants')">Người ở</a>
          <a href="#payments" :class="sectionLinkClass('payments')">Thanh toán</a>
          <a href="#services" :class="sectionLinkClass('services')">Dịch vụ</a>
          <a href="#meter-readings" :class="sectionLinkClass('meter-readings')">Chỉ số</a>
          <a href="#handover" :class="sectionLinkClass('handover')">Bàn giao</a>
          <a v-if="checkoutSectionVisible && checkoutBundle?.enabled" href="#checkout" :class="sectionLinkClass('checkout')">Trả phòng</a>
          <a href="#history" :class="sectionLinkClass('history')">Lịch sử</a>
        </div>
        <!-- Edge fade hints the pill track scrolls further on mobile; desktop nav never overflows. -->
        <div class="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-ui-canvas to-transparent lg:hidden" aria-hidden="true" />
      </nav>

      <ContractOverviewPanel
        :contract="contract"
        :active-occupant-count="activeOccupantCount"
      />

      <ContractDocumentsSection
        :contract-id="contract.id" class="mt-4"
        @documents-changed="handoverLocked = $event.some(doc => doc.type === 'contract' && (doc.status === 'issued' || doc.status === 'signed'))"
      />

      <ContractAmendmentsSection
        :contract="contract"
        :amendments="amendments"
        :is-loading="amendmentsLoading"
        :error="amendmentsError"
        :can-manage="authStore.can('contracts.update')"
        :create-amendment="createAmendment"
        :update-amendment="updateAmendment"
        :remove-amendment="removeAmendment"
        :publish-amendment="publishAmendment"
        :cancel-amendment="cancelAmendment"
        @retry="refreshAmendments"
      />

      <ContractOccupantsSection
        :contract="contract"
        :occupants="occupants"
        :is-loading="occupantsLoading"
        :can-manage="authStore.can('contracts.update')"
        :add-occupant="addOccupant"
        :move-out="moveOut"
        :remove-occupant="removeOccupant"
      />

      <ContractPaymentsSection
        :contract="contract"
        :payments="payments"
        :is-loading="paymentsLoading"
        :can-manage="authStore.can('contracts.update')"
        :add-payment="addPayment"
        :update-payment="updatePayment"
        :remove-payment="removePayment"
      />

      <!-- Services section -->
      <UiSection id="services" title="Dịch vụ hàng tháng" class="mt-6 scroll-mt-20">
        <UiSurfacePanel density="compact">
          <ContractServicesTab
            :services="contractServices"
            :loading="servicesLoading"
            :can-delete="authStore.can('contracts.delete')"
            @update="updateContractService"
            @delete="deletingServiceId = $event"
          />
        </UiSurfacePanel>
      </UiSection>

      <!-- Handover readings section -->
      <UiSection id="meter-readings" title="Số bàn giao" class="mt-6 scroll-mt-20">
        <UiSurfacePanel density="compact">
          <ContractHandoverReadings
            :contract-id="contract.id"
            :room-id="contract.room.id"
            :start-date="contract.startDate"
            :end-date="contract.endDate"
            :status="contract.status"
          />
        </UiSurfacePanel>
      </UiSection>

      <!-- Handover inventory section -->
      <UiSection id="handover" title="Nội thất bàn giao" class="mt-6 scroll-mt-20">
        <UiSurfacePanel density="compact">
          <ContractHandoverSection :contract-id="contract.id" :room-id="contract.room.id" :renewed="!!contract.previousContractId" editable :locked="handoverLocked" @saved="handoverRevision++" />
        </UiSurfacePanel>
      </UiSection>

      <ContractCheckoutSection
        :inventory-revision="handoverRevision"
        :bundle="checkoutBundle"
        :loading="checkoutLoading"
        :error="checkoutError"
        :contract-id="contract.id"
        :contract-code="contract.contractCode"
        :contract-status="contract.status"
        :visible="checkoutSectionVisible"
        :can-manage="authStore.can('contracts.update')"
        :can-settle="authStore.can('contracts.settle')"
        :can-issue="authStore.can('billing.write')"
        :can-refund="authStore.can('contracts.refund')"
        :can-correct="authStore.can('contracts.settle') && authStore.can('billing.corrections')"
        :actions="checkout.actions"
        @retry="checkout.refresh"
        @changed="refreshContract"
      />

      <!-- Renewal form inline -->
      <UiSection v-if="showRenewalForm" title="Gia hạn hợp đồng" class="mt-6 scroll-mt-20">
        <div class="rounded-xl border border-ui-accent/40 bg-ui-surface p-4">
          <ContractRenewalForm
            :current-end-date="contract.endDate"
            :current-monthly-rent="contract.monthlyRent"
            :occupant-count="occupantsLoading || occupantsError ? undefined : activeOccupantCount"
            :service-count="servicesLoading || servicesError ? undefined : contractServices.length"
            :deposit-held="checkoutLoading || checkoutError ? undefined : depositHeld"
            :deposit-agreed="depositReceiptKeys.agreed"
            :deposit-received="depositReceiptKeys.received"
            :loading="isRenewing"
            :api-error="renewalApiError"
            @submit="handleRenew"
            @cancel="showRenewalForm = false; renewalApiError = null"
          />
        </div>
      </UiSection>

      <!-- Contract history -->
      <UiSection id="history" title="Lịch sử" class="mt-6 scroll-mt-20">
        <UiSurfacePanel density="compact">
          <ContractRenewalHistoryList
            :renewals="renewals"
            :is-loading="renewalsLoading"
            :previous-contract-id="contract.previousContractId ?? null"
            :renewal-count="contract.renewalCount"
          />
          <ContractAuditHistory
            class="mt-4"
            :contract-id="contract.id"
            :building-id="contract.buildingId"
          />
        </UiSurfacePanel>
      </UiSection>
    </template>

    <!-- Delete contract modal -->
    <UiConfirmModal
      :open="showDeleteModal"
      title="Xác nhận xoá"
      message="Bạn có chắc muốn xoá hợp đồng này? Hành động này không thể hoàn tác."
      :loading="isDeleting"
      @confirm="confirmDelete"
      @cancel="showDeleteModal = false"
    />

    <!-- Delete service modal -->
    <div v-if="deletingServiceId" class="fixed inset-0 z-50 flex items-center justify-center bg-ui-overlay/60 p-4">
      <div class="w-full max-w-sm rounded-xl bg-ui-surface border border-ui-border p-6 space-y-4">
        <h2 class="text-sm font-semibold text-ui-primary">Xoá dịch vụ khỏi hợp đồng</h2>
        <div class="flex flex-col gap-1.5">
          <label class="text-sm text-ui-muted">Lý do xoá <span class="text-status-danger">*</span></label>
          <textarea
            v-model="deleteServiceReason"
            rows="3"
            class="w-full rounded-md border border-ui-border bg-ui-deep px-3 py-2 text-base sm:text-sm text-ui-primary placeholder-ui-muted resize-none focus:outline-none focus:ring-1 focus:ring-ui-accent"
            placeholder="Nhập lý do..."
          />
        </div>
        <div class="flex gap-2">
          <UiButton
            size="sm"
            variant="danger"
            :disabled="!deleteServiceReason.trim()"
            :loading="isDeletingService"
            @click="handleDeleteService"
          >
            Xoá
          </UiButton>
          <UiButton
            size="sm"
            variant="secondary"
            :disabled="isDeletingService"
            @click="deletingServiceId = null; deleteServiceReason = ''"
          >
            Huỷ
          </UiButton>
        </div>
      </div>
    </div>
  </div>
</template>
