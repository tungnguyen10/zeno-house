<script setup lang="ts">
import { buildingOptionLabel } from '~/utils/building-label'
import type { Building } from '~/types/buildings'
import type { ApiSuccess } from '~/types/api'
import type { DepositReconciliationRow } from '~/types/deposit-reconciliation'
import { useDepositReconciliation } from '~/composables/contracts/useDepositReconciliation'
import { formatCurrency } from '~/utils/format/currency'
import { formatDateOnlyVi } from '~/utils/format/date-only'
import { contractPath } from '~/utils/routes/operational'

definePageMeta({ title: 'Đối soát tiền cọc' })

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const toast = useToast()

const buildingFilter = ref(typeof route.query.building_id === 'string' ? route.query.building_id : '')

const {
  rows, isLoading, loadError, submitError, isSubmitting,
  selected, amounts, paidAt,
  selectedCount, total, canSubmit, allSelected, someSelected,
  load, toggleAll, amountError, dateError, submit,
} = useDepositReconciliation(buildingFilter)

const { data: buildingsData } = useLazyFetch<ApiSuccess<Building[]> & { meta: { total: number } }>(
  '/api/buildings',
  { query: { limit: 100 } },
)
const buildingOptions = computed(() => [
  { value: '', label: 'Tất cả tòa nhà' },
  ...(buildingsData.value?.data ?? []).map(building => ({
    value: building.id,
    label: buildingOptionLabel(building),
  })),
])

function onBuildingChange(value: string | number | null) {
  buildingFilter.value = value == null ? '' : String(value)
}

watch(buildingFilter, (value) => {
  router.replace({ query: { ...route.query, building_id: value || undefined } })
  load()
})

onMounted(load)

const canReconcile = computed(() => authStore.can('contracts.update'))
const confirmOpen = ref(false)

const confirmMessage = computed(
  () => `Tạo ${selectedCount.value} phiếu thu cọc, tổng ${formatCurrency(total.value)}. Thao tác được ghi lịch sử và không tự hoàn tác. Ngày thu mặc định là ngày bắt đầu hợp đồng nếu bạn không đổi.`,
)

async function handleConfirm() {
  const created = await submit()
  confirmOpen.value = false
  if (created != null) toast.success(`Đã ghi nhận cọc cho ${created} hợp đồng`)
}

function toggleRow(row: DepositReconciliationRow, value: boolean) {
  selected.value[row.contractId] = value
}

const submitErrorEl = ref<HTMLElement | null>(null)
watch(submitError, async (value) => {
  if (!value) return
  await nextTick()
  submitErrorEl.value?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  submitErrorEl.value?.focus({ preventScroll: true })
})

const columns = [
  { key: 'select', label: '', width: 'w-10' },
  { key: 'contract', label: 'Hợp đồng' },
  { key: 'location', label: 'Tòa nhà / phòng' },
  { key: 'tenant', label: 'Khách thuê' },
  { key: 'startDate', label: 'Bắt đầu' },
  { key: 'agreed', label: 'Theo hợp đồng', numeric: true },
  { key: 'received', label: 'Đã nhận', numeric: true },
  { key: 'amount', label: 'Thu bổ sung', width: 'w-44 min-w-44' },
  { key: 'paidAt', label: 'Ngày thu', width: 'w-40 min-w-40' },
]
</script>

<template>
  <div>
    <UiPageHeader
      title="Đối soát tiền cọc"
      description="Hợp đồng có tiền cọc theo hợp đồng nhưng chưa ghi nhận đủ phiếu thu. Xác nhận số đã thu thực tế để hệ thống tính đúng cọc đang giữ."
      back-to="/dashboard/contracts"
      back-label="Hợp đồng"
    />

    <div class="mb-4 max-w-xs">
      <UiSelect
        :model-value="buildingFilter"
        :options="buildingOptions"
        aria-label="Lọc theo tòa nhà"
        @update:model-value="onBuildingChange"
      />
    </div>

    <div v-if="isLoading && rows.length === 0" class="space-y-3" data-test="loading">
      <UiSkeleton v-for="n in 5" :key="n" class="h-16 rounded-xl" />
    </div>

    <UiAlert v-else-if="loadError" severity="danger" data-test="load-error">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <span>{{ loadError }}</span>
        <UiButton variant="secondary" size="sm" @click="load()">Thử lại</UiButton>
      </div>
    </UiAlert>

    <UiEmptyState
      v-else-if="rows.length === 0"
      title="Không còn hợp đồng nào cần đối soát cọc."
      data-test="empty"
    />

    <template v-else>
      <div v-if="submitError" ref="submitErrorEl" tabindex="-1" class="mb-4 outline-none" data-test="submit-error">
        <UiAlert severity="danger">{{ submitError }}</UiAlert>
      </div>

      <!-- Desktop table -->
      <div class="hidden xl:block">
        <UiTable :rows="rows" :columns="columns" row-key="contractId" caption="Hợp đồng cần đối soát tiền cọc">
          <template #header-select>
            <UiCheckbox
              :model-value="allSelected"
              :indeterminate="someSelected"
              aria-label="Chọn tất cả hợp đồng"
              @update:model-value="toggleAll"
            />
          </template>
          <template #cell-select="{ row }">
            <UiCheckbox
              :model-value="!!selected[(row as DepositReconciliationRow).contractId]"
              :aria-label="`Chọn hợp đồng ${(row as DepositReconciliationRow).contractCode}`"
              @update:model-value="toggleRow(row as DepositReconciliationRow, $event)"
            />
          </template>
          <template #cell-contract="{ row }">
            <NuxtLink
              :to="contractPath({ id: (row as DepositReconciliationRow).contractId, contractCode: (row as DepositReconciliationRow).contractCode })"
              class="whitespace-nowrap font-mono text-xs tabular-nums text-ui-accent hover:underline"
            >
              {{ (row as DepositReconciliationRow).contractCode }}
            </NuxtLink>
          </template>
          <template #cell-location="{ row }">
            <div class="max-w-40 min-w-0" :title="`${(row as DepositReconciliationRow).buildingName} / ${(row as DepositReconciliationRow).roomLabel}`">
              <p class="truncate text-ui-primary">{{ (row as DepositReconciliationRow).buildingName }}</p>
              <p class="truncate text-xs text-ui-muted">{{ (row as DepositReconciliationRow).roomLabel }}</p>
            </div>
          </template>
          <template #cell-tenant="{ row }">
            <span class="block max-w-36 truncate" :title="(row as DepositReconciliationRow).tenantName">{{ (row as DepositReconciliationRow).tenantName }}</span>
          </template>
          <template #cell-startDate="{ row }">
            <span class="whitespace-nowrap">{{ formatDateOnlyVi((row as DepositReconciliationRow).startDate) }}</span>
          </template>
          <template #cell-agreed="{ row }">
            <span class="whitespace-nowrap">{{ formatCurrency((row as DepositReconciliationRow).agreed) }}</span>
          </template>
          <template #cell-received="{ row }">
            <span class="whitespace-nowrap">{{ formatCurrency((row as DepositReconciliationRow).received) }}</span>
          </template>
          <template #cell-amount="{ row }">
            <UiInput
              class="min-w-36"
              v-model="amounts[(row as DepositReconciliationRow).contractId]"
              type="number"
              number-mode="currency"
              density="compact"
              :disabled="isSubmitting"
              :error="selected[(row as DepositReconciliationRow).contractId] ? amountError(row as DepositReconciliationRow) : undefined"
              :aria-label="`Thu bổ sung ${(row as DepositReconciliationRow).contractCode}`"
            />
          </template>
          <template #cell-paidAt="{ row }">
            <UiDatePicker
              class="min-w-36"
              v-model="paidAt[(row as DepositReconciliationRow).contractId]"
              density="compact"
              :disabled="isSubmitting"
              :error="selected[(row as DepositReconciliationRow).contractId] ? dateError(row as DepositReconciliationRow) : undefined"
              :aria-label="`Ngày thu ${(row as DepositReconciliationRow).contractCode}`"
            />
          </template>
        </UiTable>
      </div>

      <!-- Mobile cards -->
      <div class="space-y-3 xl:hidden">
        <UiCheckbox
          :model-value="allSelected"
          :indeterminate="someSelected"
          label="Chọn tất cả hợp đồng"
          @update:model-value="toggleAll"
        />
        <article
          v-for="row in rows"
          :key="row.contractId"
          class="min-w-0 rounded-xl border border-ui-border bg-ui-surface p-3"
        >
          <div class="flex items-start gap-3">
            <UiCheckbox
              :model-value="!!selected[row.contractId]"
              :aria-label="`Chọn hợp đồng ${row.contractCode}`"
              @update:model-value="toggleRow(row, $event)"
            />
            <div class="min-w-0 flex-1">
              <NuxtLink :to="contractPath({ id: row.contractId, contractCode: row.contractCode })" class="font-mono text-xs text-ui-accent hover:underline">
                {{ row.contractCode }}
              </NuxtLink>
              <p class="mt-0.5 truncate text-sm font-medium text-ui-primary">{{ row.buildingName }} / {{ row.roomLabel }}</p>
              <p class="truncate text-xs text-ui-muted">{{ row.tenantName }} · {{ formatDateOnlyVi(row.startDate) }}</p>
            </div>
          </div>
          <dl class="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div>
              <dt class="text-ui-muted">Theo hợp đồng</dt>
              <dd class="font-semibold text-ui-primary tabular-nums">{{ formatCurrency(row.agreed) }}</dd>
            </div>
            <div>
              <dt class="text-ui-muted">Đã nhận</dt>
              <dd class="font-semibold text-ui-primary tabular-nums">{{ formatCurrency(row.received) }}</dd>
            </div>
          </dl>
          <div class="mt-3 grid gap-3 min-[420px]:grid-cols-2">
            <UiInput
              v-model="amounts[row.contractId]"
              label="Thu bổ sung"
              type="number"
              number-mode="currency"
              :disabled="isSubmitting"
              :error="selected[row.contractId] ? amountError(row) : undefined"
            />
            <UiDatePicker
              v-model="paidAt[row.contractId]"
              label="Ngày thu"
              :disabled="isSubmitting"
              :error="selected[row.contractId] ? dateError(row) : undefined"
            />
          </div>
        </article>
      </div>

      <div v-if="canReconcile">
        <div aria-hidden="true" class="h-24 lg:h-16" />
        <div
          role="region"
          aria-label="Xác nhận đã thu"
          class="fixed inset-x-3 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-30 flex flex-col gap-3 rounded-2xl border border-ui-border bg-ui-chrome/95 p-3 shadow-lg backdrop-blur-md sm:flex-row sm:items-center sm:justify-between lg:sticky lg:inset-x-auto lg:bottom-3 lg:rounded-xl lg:bg-ui-surface/95"
          data-test="footer"
        >
          <p class="text-sm text-ui-primary" data-test="summary">
            Đã chọn {{ selectedCount }} hợp đồng · Tổng {{ formatCurrency(total) }}
          </p>
          <UiButton :disabled="!canSubmit" :loading="isSubmitting" @click="confirmOpen = true">
            Xác nhận đã thu
          </UiButton>
        </div>
      </div>
    </template>

    <UiConfirmModal
      :open="confirmOpen"
      title="Xác nhận đã thu"
      :message="confirmMessage"
      confirm-label="Xác nhận đã thu"
      :loading="isSubmitting"
      @confirm="handleConfirm"
      @cancel="confirmOpen = false"
    />
  </div>
</template>
