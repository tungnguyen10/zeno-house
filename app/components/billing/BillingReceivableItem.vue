<script setup lang="ts">
import type { ReceivableItem } from '~/types/finance'
import { dueDateLabel, periodMonthYear } from '~/utils/billing/receivables'
import { formatCurrency } from '~/utils/format/currency'
import { invoicePath } from '~/utils/routes/operational'

const props = defineProps<{
  item: ReceivableItem
  /** Name the building; off on a screen that is already about one building. */
  showBuilding?: boolean
}>()

const title = computed(() => {
  const room = props.item.roomNumber ? `Phòng ${props.item.roomNumber}` : 'Không có phòng'
  return props.showBuilding ? `${props.item.building.name} · ${room}` : room
})
const detail = computed(() => {
  const due = dueDateLabel(props.item)
  return [
    `Kỳ ${periodMonthYear(props.item.period)}`,
    due && `đến hạn ${due}`,
    props.item.partial && 'đã thu một phần',
  ].filter(Boolean).join(' · ')
})
const to = computed(() => invoicePath({ id: props.item.invoiceId, invoiceCode: props.item.invoiceCode }))
</script>

<template>
  <NuxtLink
    :to="to"
    class="group -mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-ui-hover active:bg-ui-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
  >
    <span class="min-w-0 flex-1">
      <span class="block truncate text-sm font-medium text-ui-primary">{{ title }}</span>
      <span class="mt-0.5 block text-xs text-ui-muted">{{ detail }}</span>
    </span>
    <span
      class="whitespace-nowrap text-sm font-medium tabular-nums"
      :class="item.overdue ? 'text-status-danger' : 'text-ui-primary'"
    >{{ formatCurrency(item.balanceVnd) }}</span>
    <IconChevronRight class="h-4 w-4 shrink-0 text-ui-muted transition group-hover:translate-x-0.5" aria-hidden="true" />
  </NuxtLink>
</template>
