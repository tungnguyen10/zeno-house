<script setup lang="ts">
import type { TenantContractSummary } from '~/types/tenant-portal'
import type { PortalTodayParts } from '~/utils/tenant-portal/home-insights'
import { contractEndNotice } from '~/utils/tenant-portal/contract-end'
import { portalGivenName } from '~/utils/tenant-portal/home-insights'

const props = defineProps<{
  greeting: string
  fullName: string | null | undefined
  today: PortalTodayParts
  daypart: 'morning' | 'day' | 'evening'
  /** Active housing; null renders a plain "no residence" line. */
  contract?: Pick<TenantContractSummary, 'roomNumber' | 'buildingName' | 'assignmentRole' | 'primaryTenantName' | 'endDate' | 'status'> | null
}>()

const name = computed(() => portalGivenName(props.fullName) ?? 'bạn')
const roommateLabel = computed(() => {
  if (props.contract?.assignmentRole !== 'roommate') return null
  return props.contract.primaryTenantName ? `Người ở cùng · hợp đồng của ${props.contract.primaryTenantName}` : 'Người ở cùng'
})
const endNotice = computed(() => props.contract?.status === 'active' ? contractEndNotice(props.contract.endDate) : null)
</script>

<template>
  <div data-home-hero class="min-w-0 px-1">
    <p class="portal-type-caption flex items-center gap-1.5 text-portal-body">
      <IconMoon v-if="daypart === 'evening'" class="size-3.5 shrink-0 text-portal-accent" aria-hidden="true" />
      <IconSun v-else class="size-3.5 shrink-0 text-portal-accent" aria-hidden="true" />
      <time data-hero-date :datetime="today.iso" class="tabular-nums">{{ today.label }}</time>
    </p>
    <p class="portal-type-title mt-1.5 font-bold tracking-tight text-portal-title [overflow-wrap:anywhere]">
      <span data-hero-greeting>{{ greeting }},</span>{{ ' ' }}<span data-hero-name class="text-portal-accent">{{ name }}</span>
    </p>

    <NuxtLink
      v-if="contract"
      to="/portal/room"
      data-portal-identity
      class="group -mx-1 mt-0.5 flex min-h-11 max-w-full items-center gap-1.5 rounded-lg px-1 text-portal-body transition-colors [transition-duration:var(--portal-motion-micro)] [@media(hover:hover)]:hover:text-portal-title focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent motion-reduce:transition-none"
    >
      <IconBuilding class="size-4 shrink-0 text-portal-accent" aria-hidden="true" />
      <span class="portal-type-body min-w-0 truncate">
        Phòng <span data-room-code class="portal-money font-semibold text-portal-title">{{ contract.roomNumber }}</span> · <span data-building-name>{{ contract.buildingName }}</span>
      </span>
      <IconChevronRight class="size-4 shrink-0 text-portal-muted transition-transform [transition-duration:var(--portal-motion-micro)] [@media(hover:hover)]:group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
      <span v-if="roommateLabel" class="sr-only">. {{ roommateLabel }}</span>
    </NuxtLink>
    <p v-else data-portal-identity class="portal-type-body mt-1 text-portal-muted">Chưa có nơi ở đang hoạt động.</p>

    <p v-if="roommateLabel" aria-hidden="true" class="portal-type-caption -mt-1.5 truncate pl-[22px] text-portal-muted">{{ roommateLabel }}</p>
    <p v-if="endNotice" data-hero-contract-end class="portal-type-caption mt-1 inline-flex items-center gap-1 rounded-full bg-portal-warning/10 px-2 py-0.5 font-semibold text-portal-warning-ink">
      Hợp đồng {{ endNotice.label.toLowerCase() }}
    </p>
  </div>
</template>
