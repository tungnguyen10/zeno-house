<script setup lang="ts">
import type { Building } from '~/types/buildings'
import type { Occupancy } from '~/types/property'
import { roomsListPath } from '~/utils/routes/context'

type OccupancyState = 'legacy' | 'loading' | 'error' | 'ready'

const props = withDefaults(defineProps<{
  building: Building
  occupancy?: Occupancy | null
  occupancyState?: OccupancyState
  activeServices?: number
  /** Hide the three figures when the screen shows its own metrics. */
  hideMetrics?: boolean
}>(), {
  occupancy: null,
  occupancyState: 'legacy',
  activeServices: undefined,
})

const emit = defineEmits<{ retry: [] }>()

const occupancyCell = ref<HTMLElement | null>(null)

// The button unmounts as soon as loading starts; park focus on the cell so keyboard users keep their place.
function retry() {
  occupancyCell.value?.focus()
  emit('retry')
}

// With the shared rule on, Phòng shows the same total as Đang ở (archived rooms excluded).
const roomCount = computed(() =>
  props.occupancyState === 'ready' && props.occupancy ? props.occupancy.total : props.building.totalRooms,
)

// "—" plus a reason, never 0, when there is no number to show.
const occupancyGap = computed(() => {
  if (props.occupancyState === 'error') return 'Không tải được'
  if (props.occupancyState === 'ready' && !props.occupancy) return 'Chưa có phòng'
  return null
})
</script>

<template>
  <UiSurfacePanel as="section">
    <div class="min-w-0">
      <div class="flex flex-wrap items-center gap-2">
        <UiBadge variant="neutral">#{{ building.code }}</UiBadge>
        <UiStatusBadge :status="building.status" />
        <UiBadge
          v-if="building.isQa"
          variant="accent"
          data-test="building-qa-badge"
          title="Tòa QA: người thuê giả, dùng để kiểm thử"
        >QA</UiBadge>
      </div>
      <p class="mt-1.5 flex items-start gap-1 text-sm text-ui-muted">
        <IconMapPin class="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span class="truncate">{{ building.address }}</span>
      </p>
      <p v-if="building.description" class="mt-1.5 text-sm text-ui-muted">{{ building.description }}</p>
    </div>

    <dl v-if="!hideMetrics" class="mt-4 grid grid-cols-1 divide-y divide-ui-border overflow-hidden rounded-lg border border-ui-border bg-ui-deep/30 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      <div class="px-4 py-2.5" data-test="hero-rooms">
        <dt class="flex items-center gap-1.5 text-xs text-ui-muted">
          <IconDoor class="h-3.5 w-3.5" aria-hidden="true" />
          Phòng
        </dt>
        <dd class="mt-0.5 flex items-baseline gap-2">
          <span class="text-base font-semibold text-ui-primary tabular-nums">{{ roomCount }}</span>
          <NuxtLink
            v-if="roomCount === 0"
            :to="roomsListPath({ buildingId: building.id })"
            class="text-xs text-ui-accent hover:underline"
          >
            Thêm phòng
          </NuxtLink>
        </dd>
      </div>

      <div
        ref="occupancyCell"
        tabindex="-1"
        class="px-4 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ui-accent/40"
        data-test="hero-occupancy"
      >
        <dt class="flex items-center gap-1.5 text-xs text-ui-muted">
          <IconUsers class="h-3.5 w-3.5" aria-hidden="true" />
          Đang ở
        </dt>
        <dd v-if="occupancyState === 'loading'" class="mt-0.5 flex h-6 items-center" aria-busy="true">
          <UiSkeleton class="h-4 w-12" data-test="hero-occupancy-loading" aria-hidden="true" />
          <span class="sr-only">Đang tải</span>
        </dd>
        <dd v-else-if="occupancyGap" class="mt-0.5 flex items-baseline gap-2">
          <span class="text-base font-semibold text-ui-muted" aria-hidden="true">—</span>
          <span class="text-xs text-ui-muted">{{ occupancyGap }}</span>
          <button
            v-if="occupancyState === 'error'"
            type="button"
            class="rounded-sm text-xs text-ui-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
            @click="retry"
          >
            Thử lại
          </button>
        </dd>
        <dd v-else-if="occupancyState === 'ready' && occupancy" class="mt-0.5 text-base font-semibold text-ui-primary tabular-nums">
          {{ occupancy.occupied }}/{{ occupancy.total }}<span class="sr-only"> phòng</span>
        </dd>
        <dd v-else class="mt-0.5 text-base font-semibold text-ui-primary">0</dd>
      </div>

      <div class="px-4 py-2.5">
        <dt class="flex items-center gap-1.5 text-xs text-ui-muted">
          <IconLayers class="h-3.5 w-3.5" aria-hidden="true" />
          Dịch vụ
        </dt>
        <dd class="mt-0.5 text-base font-semibold text-ui-primary">{{ activeServices ?? building.serviceSummary.activeCount }}</dd>
      </div>
    </dl>
  </UiSurfacePanel>
</template>
