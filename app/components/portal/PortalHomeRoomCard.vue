<script setup lang="ts">
import type { TenantContractSummary } from '~/types/tenant-portal'
import { formatViDate } from '~/utils/format/time'

const props = defineProps<{
  contract: Pick<
    TenantContractSummary,
    'roomNumber' | 'buildingName' | 'assignmentRole' | 'primaryTenantName' | 'endDate' | 'status'
  > | null
}>()

const roleLabel = computed(() => {
  if (props.contract?.assignmentRole !== 'roommate') return 'Người thuê chính'
  return props.contract.primaryTenantName
    ? `Người ở cùng · hợp đồng của ${props.contract.primaryTenantName}`
    : 'Người ở cùng'
})
</script>

<template>
  <NuxtLink
    v-if="contract"
    to="/portal/room"
    data-portal-identity
    class="group block rounded-2xl border border-portal-border bg-portal-surface p-3 shadow-[var(--portal-elevation-resting)] transition-[background-color,transform] [transition-duration:var(--portal-motion-micro)] [transition-timing-function:var(--portal-ease-out)] [@media(hover:hover)]:hover:bg-portal-surface-muted active:scale-[0.99] active:bg-portal-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:active:scale-100"
  >
    <div class="flex gap-3">
      <span aria-hidden="true" class="flex size-16 shrink-0 items-center justify-center rounded-xl bg-portal-accent-soft text-portal-accent">
        <IconBuilding class="size-7" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p class="portal-type-title min-w-0 break-words font-bold text-portal-title">
            Phòng <span data-room-code class="portal-money">{{ contract.roomNumber }}</span>
          </p>
          <span
            v-if="contract.status === 'active'"
            data-room-status
            class="portal-type-caption shrink-0 whitespace-nowrap rounded-full bg-portal-positive/10 px-2 py-0.5 font-semibold text-portal-positive-ink"
          >Đang thuê</span>
        </div>
        <p data-building-name class="portal-type-body truncate text-portal-body">{{ contract.buildingName }}</p>
        <p class="portal-type-caption mt-0.5 line-clamp-2 text-portal-muted">{{ roleLabel }}</p>
      </div>
    </div>
    <div class="mt-3 flex items-center gap-2 border-t border-portal-border pt-3">
      <IconDocumentText class="size-4 shrink-0 text-portal-accent" aria-hidden="true" />
      <span data-room-contract class="portal-type-caption min-w-0 flex-1 truncate text-portal-body">
        Hợp đồng đến {{ formatViDate(contract.endDate) }}
      </span>
      <span class="portal-type-label inline-flex shrink-0 items-center gap-0.5 text-portal-accent">
        Xem nơi ở<IconChevronRight class="size-4 transition-transform [transition-duration:var(--portal-motion-micro)] [@media(hover:hover)]:group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
      </span>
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
