<script setup lang="ts">
import type { TenantContractSummary } from '~/types/tenant-portal'
import { formatViDate } from '~/utils/format/time'
import { portalRemainingLabel, portalTermProgress } from '~/utils/tenant-portal/home-insights'

const props = defineProps<{
  contract: Pick<
    TenantContractSummary,
    'roomNumber' | 'buildingName' | 'assignmentRole' | 'primaryTenantName' | 'endDate' | 'status'
  > & Partial<Pick<TenantContractSummary, 'startDate'>> | null
}>()

const roleLabel = computed(() => {
  if (props.contract?.assignmentRole !== 'roommate') return 'Người thuê chính'
  return props.contract.primaryTenantName
    ? `Người ở cùng · hợp đồng của ${props.contract.primaryTenantName}`
    : 'Người ở cùng'
})
const term = computed(() => props.contract ? portalTermProgress(props.contract.startDate, props.contract.endDate) : null)
</script>

<template>
  <NuxtLink
    v-if="contract"
    to="/portal/room"
    data-portal-identity
    class="group block rounded-2xl border border-portal-border bg-portal-surface p-4 shadow-[var(--portal-elevation-resting)] transition-[background-color,transform] [transition-duration:var(--portal-motion-micro)] [transition-timing-function:var(--portal-ease-out)] [@media(hover:hover)]:hover:bg-portal-surface-muted active:scale-[0.99] active:bg-portal-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:active:scale-100"
  >
    <div class="flex items-center gap-3">
      <span aria-hidden="true" class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-portal-accent-soft text-portal-accent">
        <IconBuilding class="size-5" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <p class="portal-type-heading min-w-0 break-words text-portal-title">
            Phòng <span data-room-code class="portal-money">{{ contract.roomNumber }}</span>
          </p>
          <span
            v-if="contract.status === 'active'"
            data-room-status
            class="portal-type-caption shrink-0 whitespace-nowrap rounded-full bg-portal-positive/10 px-2 py-0.5 font-semibold text-portal-positive-ink"
          >Đang thuê</span>
        </div>
        <p class="portal-type-caption mt-0.5 truncate text-portal-body">
          <span data-building-name>{{ contract.buildingName }}</span> · {{ roleLabel }}
        </p>
      </div>
      <IconChevronRight class="size-4 shrink-0 text-portal-muted transition-transform [transition-duration:var(--portal-motion-micro)] [@media(hover:hover)]:group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
    </div>
    <div class="mt-3 border-t border-portal-border pt-3">
      <div class="flex items-baseline justify-between gap-3">
        <span data-room-contract class="portal-type-caption min-w-0 truncate text-portal-body">Hợp đồng đến {{ formatViDate(contract.endDate) }}</span>
        <span v-if="term" data-room-term class="portal-type-caption shrink-0 font-semibold text-portal-title">{{ portalRemainingLabel(term.remainingDays) }}</span>
      </div>
      <div v-if="term" data-room-term-meter aria-hidden="true" class="mt-2 h-1.5 overflow-hidden rounded-full bg-portal-surface-muted">
        <div class="portal-meter-fill h-full rounded-full bg-portal-accent" :style="{ width: `${Math.max(3, term.percent)}%` }" />
      </div>
    </div>
  </NuxtLink>

  <div
    v-else
    data-empty-tag
    class="flex items-center gap-3 rounded-2xl border border-dashed border-portal-border-strong p-3"
  >
    <span aria-hidden="true" class="flex size-16 shrink-0 items-center justify-center rounded-xl bg-portal-surface-muted text-portal-muted">
      <IconBuilding class="size-7" />
    </span>
    <p data-portal-identity class="portal-type-body text-portal-body">Chưa có nơi ở đang hoạt động.</p>
  </div>
</template>
