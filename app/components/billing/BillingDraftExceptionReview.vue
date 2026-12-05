<script setup lang="ts">
import { computed, ref } from 'vue'
import type { DraftExceptionItem } from '~/utils/billing/draft-exceptions'

const props = defineProps<{
  items: DraftExceptionItem[]
}>()

const emit = defineEmits<{
  focus: [item: DraftExceptionItem]
}>()

const blockerCount = computed(() => props.items.filter(item => item.severity === 'blocker').length)
const warningCount = computed(() => props.items.length - blockerCount.value)

// null = follow the default (open when any blocker exists) until the user toggles.
const userExpanded = ref<boolean | null>(null)
const expanded = computed(() => userExpanded.value ?? blockerCount.value > 0)

const listId = 'billing-draft-exception-list'

function toggle() {
  userExpanded.value = !expanded.value
}
</script>

<template>
  <section
    v-if="items.length > 0"
    class="rounded-lg border border-ui-border bg-ui-surface"
    aria-label="Cần xử lý trước khi phát hành"
  >
    <header class="flex flex-wrap items-center gap-2 px-3 py-2">
      <h3 class="text-sm font-semibold text-ui-primary">Cần xử lý trước khi phát hành</h3>
      <UiBadge v-if="blockerCount > 0" variant="danger" size="sm">{{ blockerCount }} lỗi chặn</UiBadge>
      <UiBadge v-if="warningCount > 0" variant="warning" size="sm">{{ warningCount }} cảnh báo</UiBadge>
      <button
        type="button"
        class="ml-auto min-h-11 rounded px-2 text-sm font-medium text-ui-accent hover:bg-ui-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent md:min-h-0 md:py-1"
        :aria-expanded="expanded"
        :aria-controls="listId"
        @click="toggle"
      >
        {{ expanded ? 'Thu gọn' : `Xem ${items.length} mục` }}
      </button>
    </header>

    <ul
      v-if="expanded"
      :id="listId"
      role="list"
      class="max-h-[22rem] divide-y divide-ui-border overflow-y-auto border-t border-ui-border"
    >
      <li
        v-for="item in items"
        :key="item.id"
        class="flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2"
      >
        <IconAlertCircle
          class="mt-0.5 h-4 w-4 shrink-0"
          :class="item.severity === 'blocker' ? 'text-status-danger' : 'text-status-warning'"
          aria-hidden="true"
        />
        <div class="min-w-0 flex-1 basis-56">
          <div class="flex min-w-0 items-baseline gap-2 text-sm">
            <span v-if="item.roomNumber" class="shrink-0 font-semibold tabular-nums text-ui-primary">{{ item.roomNumber }}</span>
            <span v-if="item.tenantName" class="truncate text-ui-muted">{{ item.tenantName }}</span>
          </div>
          <p class="text-sm text-ui-primary">{{ item.label }}</p>
          <p class="text-xs text-ui-muted">{{ item.message }}</p>
        </div>
        <NuxtLink
          v-if="item.target.kind === 'link'"
          :to="item.target.href"
          data-test="exception-link"
          class="inline-flex min-h-11 items-center whitespace-nowrap rounded px-3 text-sm font-medium text-ui-accent hover:bg-ui-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent"
        >{{ item.actionLabel }}</NuxtLink>
        <UiButton
          v-else
          variant="ghost"
          size="sm"
          class="min-h-11 whitespace-nowrap"
          data-test="exception-action"
          @click="emit('focus', item)"
        >
          {{ item.actionLabel }}
        </UiButton>
      </li>
    </ul>
  </section>
</template>
