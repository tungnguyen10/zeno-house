<script setup lang="ts">
import type { BuildingRoomStats } from '~/types/dashboard'
import { formatRateVi } from '~/utils/format/percent'

const props = defineProps<{
  rooms: BuildingRoomStats
}>()

const rate = computed(() => (props.rooms.total > 0 ? props.rooms.occupied / props.rooms.total : null))
const legend = computed(() => [
  { key: 'occupied', label: 'Đang thuê', count: props.rooms.occupied, tone: 'bg-ui-accent' },
  { key: 'available', label: 'Trống', count: props.rooms.available, tone: 'bg-status-success/80' },
  { key: 'maintenance', label: 'Bảo trì', count: props.rooms.maintenance, tone: 'bg-status-warning' },
])
</script>

<template>
  <UiSurfacePanel as="section" data-dashboard-card="occupancy" aria-labelledby="dashboard-occupancy-title">
    <h2 id="dashboard-occupancy-title" class="text-sm font-semibold text-ui-primary">Lấp đầy</h2>
    <p class="mt-1 text-2xl font-semibold tabular-nums text-ui-primary" data-test="occupancy-rate">{{ formatRateVi(rate) }}</p>
    <template v-if="rate !== null">
      <p class="text-xs text-ui-muted">
        {{ rooms.occupied }}/{{ rooms.total }} phòng<template v-if="rooms.maintenance > 0">, gồm cả phòng bảo trì</template>
      </p>
      <div class="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full bg-ui-border" aria-hidden="true">
        <template v-for="part in legend" :key="part.key">
          <div v-if="part.count > 0" :class="part.tone" :style="{ flex: part.count }" />
        </template>
      </div>
      <dl class="mt-3 space-y-1.5 text-sm">
        <div v-for="part in legend" :key="part.key" class="flex items-baseline justify-between gap-3">
          <dt class="inline-flex items-center gap-2 text-ui-primary">
            <span class="h-2 w-2 rounded-full" :class="part.tone" aria-hidden="true" />{{ part.label }}
          </dt>
          <dd class="font-medium tabular-nums text-ui-primary">{{ part.count }}</dd>
        </div>
      </dl>
    </template>
    <p v-else class="mt-1 text-sm text-ui-muted">Chưa có phòng.</p>
  </UiSurfacePanel>
</template>
