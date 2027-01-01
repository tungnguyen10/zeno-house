<script setup lang="ts">
import type { PendingOperation } from '~/types/dashboard'
import { pendingOperationPath } from '~/utils/routes/operational'
import { formatCurrency } from '~/utils/format/currency'
import {
  pendingOperationLabel,
  pendingOperationPeriodLabel,
  pendingOperationSeverityDotClass,
} from '~/utils/constants/dashboard-operations'

defineProps<{
  items: PendingOperation[]
}>()

</script>

<template>
  <UiEmptyState
    v-if="!items.length"
    variant="success"
    size="sm"
    title="Không có việc tồn"
    description="Mọi kỳ vận hành đã ổn. Quay lại sau khi có cảnh báo mới."
  />
  <!-- From `lg` the panel is half the page: the two-line row keeps building names readable. -->
  <div v-else data-pending-list class="overflow-hidden">
    <NuxtLink
      v-for="item in items"
      :key="`${item.type}-${item.building.id}-${item.period}`"
      :to="pendingOperationPath(item)"
      class="grid grid-cols-[0.5rem_auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-b border-ui-border px-1 py-3 last:border-b-0 hover:bg-ui-hover active:bg-ui-hover sm:max-lg:grid-cols-[14px_minmax(7rem,_8rem)_1fr_5rem_3rem_minmax(5rem,_7rem)] sm:max-lg:gap-y-0 sm:max-lg:px-3"
    >
      <span class="col-start-1 row-span-2 row-start-1 inline-block h-2 w-2 shrink-0 rounded-full sm:max-lg:col-start-auto sm:max-lg:row-span-1 sm:max-lg:row-start-auto" :class="pendingOperationSeverityDotClass(item.severity)" aria-hidden="true" />
      <span class="col-start-2 row-start-2 text-xs text-ui-muted sm:max-lg:col-start-auto sm:max-lg:row-start-auto sm:max-lg:font-medium sm:max-lg:text-ui-primary">{{ pendingOperationLabel(item.type) }}</span>
      <span class="col-span-2 col-start-2 row-start-1 min-w-0 truncate text-sm font-medium text-ui-primary sm:max-lg:col-span-1 sm:max-lg:col-start-auto sm:max-lg:row-start-auto sm:max-lg:font-normal">{{ item.building.name }}</span>
      <span class="col-start-3 row-start-2 truncate text-xs text-ui-muted sm:max-lg:col-start-auto sm:max-lg:row-start-auto">{{ pendingOperationPeriodLabel(item) }}</span>
      <span class="col-start-4 row-start-2 text-right text-xs tabular-nums text-ui-muted sm:max-lg:col-start-auto sm:max-lg:row-start-auto sm:max-lg:text-sm">{{ item.count }}</span>
      <span class="col-start-4 row-start-1 whitespace-nowrap text-right text-sm tabular-nums sm:max-lg:col-start-auto sm:max-lg:row-start-auto" :class="item.amount && item.amount > 0 ? 'text-status-danger font-medium' : 'text-ui-muted'">
        {{ item.amount !== undefined ? formatCurrency(item.amount) : '—' }}
      </span>
    </NuxtLink>
  </div>
</template>
