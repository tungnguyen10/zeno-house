<script setup lang="ts">
import type { ContractMoveInStatus } from '~/types/contract-move-in'
import type { MoveInItem } from '~/utils/contracts/move-in-items'
import { buildMoveInItems, pendingCount } from '~/utils/contracts/move-in-items'

const props = defineProps<{
  status: ContractMoveInStatus | null
  loading: boolean
  error: string | null
}>()

const emit = defineEmits<{
  (e: 'retry'): void
  (e: 'download', documentId: string): void
}>()

const items = computed<MoveInItem[]>(() => (props.status && !props.loading && !props.error ? buildMoveInItems(props.status) : []))

const summary = computed(() => {
  const pending = pendingCount(items.value)
  if (pending > 0) return `Còn ${pending} việc cần làm`
  return items.value.some(i => i.state === 'unavailable')
    ? 'Không còn việc nào bạn có thể làm ở đây'
    : 'Đã hoàn tất các việc sau khi tạo hợp đồng'
})

const badgeByState = {
  done: { variant: 'success', label: 'Đã xong' },
  pending: { variant: 'warning', label: 'Cần làm' },
  not_required: { variant: 'neutral', label: 'Không cần' },
  unavailable: { variant: 'neutral', label: 'Không khả dụng' },
} as const
</script>

<template>
  <UiSurfacePanel density="compact">
    <div v-if="loading || (!status && !error)" class="space-y-2" aria-busy="true">
      <UiSkeleton v-for="n in 4" :key="n" class="h-12 w-full" />
    </div>

    <UiAlert v-else-if="error" severity="warning">
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span>{{ error }}</span>
        <UiButton data-test="move-in-retry" size="sm" variant="secondary" @click="emit('retry')">
          Thử lại
        </UiButton>
      </div>
    </UiAlert>

    <template v-else-if="status">
      <p class="mb-2 text-sm font-semibold text-ui-text">{{ summary }}</p>
      <ul role="list" class="divide-y divide-ui-border">
        <li
          v-for="entry in items"
          :key="entry.key"
          data-test="move-in-item"
          class="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
        >
          <div class="flex min-w-0 items-start gap-3">
            <IconCheckCircle v-if="entry.state === 'done'" class="mt-0.5 size-5 shrink-0 text-status-success" aria-hidden="true" />
            <IconAlertCircle v-else-if="entry.state === 'pending'" class="mt-0.5 size-5 shrink-0 text-status-warning" aria-hidden="true" />
            <IconInfoCircle v-else class="mt-0.5 size-5 shrink-0 text-ui-muted" aria-hidden="true" />
            <div class="min-w-0">
              <p class="text-sm font-medium text-ui-text">{{ entry.title }}</p>
              <p v-if="entry.detail" class="text-xs text-ui-muted">{{ entry.detail }}</p>
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-3 pl-8 sm:pl-0">
            <UiBadge :variant="badgeByState[entry.state].variant" size="sm">
              {{ badgeByState[entry.state].label }}
            </UiBadge>
            <NuxtLink
              v-if="entry.href && entry.actionLabel"
              :to="entry.href"
              class="inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-medium text-ui-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
            >
              {{ entry.actionLabel }}
              <IconArrowRight class="size-4" aria-hidden="true" />
            </NuxtLink>
            <UiButton
              v-else-if="entry.downloadDocumentId"
              class="min-h-11"
              data-test="move-in-download"
              size="sm"
              variant="secondary"
              @click="emit('download', entry.downloadDocumentId)"
            >
              {{ entry.actionLabel }}
            </UiButton>
          </div>
        </li>
      </ul>
    </template>
  </UiSurfacePanel>
</template>
