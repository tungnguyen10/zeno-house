<script setup lang="ts">
import type { ReceivableItem } from '~/types/finance'
import type { Room } from '~/types/rooms'
import { roomPath } from '~/utils/routes/operational'

const props = defineProps<{
  rooms: Room[]
  /** Unpaid invoices of the building; overdue ones mark their room. */
  items: ReceivableItem[]
}>()

const STATUS: Record<string, { label: string, tile: string, text: string }> = {
  occupied: { label: 'Đang thuê', tile: 'border-ui-border', text: 'text-ui-muted' },
  available: { label: 'Trống', tile: 'border-status-success/40 bg-status-success/10', text: 'text-status-success' },
  maintenance: { label: 'Bảo trì', tile: 'border-status-warning/50 bg-status-warning/10', text: 'text-status-warning' },
}
const OVERDUE = { tile: 'border-status-danger/40 bg-status-danger/10', text: 'text-status-danger' }

const oldestOverdue = computed(() => {
  const periods = new Map<string, string>()
  for (const item of props.items) {
    if (!item.overdue || !item.roomId) continue
    const known = periods.get(item.roomId)
    if (!known || item.period < known) periods.set(item.roomId, item.period)
  }
  return periods
})

function toTile(room: Room) {
  const status = STATUS[room.status] ?? { label: room.status, tile: 'border-ui-border', text: 'text-ui-muted' }
  const period = oldestOverdue.value.get(room.id)
  if (!period) return { room, label: status.label, tile: status.tile, text: status.text }
  const debt = `kỳ ${period.slice(5, 7)}/${period.slice(0, 4)}`
  // An empty or closed room can still owe money: keep its status readable.
  const label = room.status === 'occupied' ? `Quá hạn ${debt}` : `${status.label}, quá hạn ${debt}`
  return { room, label, ...OVERDUE }
}

const floors = computed(() => {
  const byFloor = new Map<number, Room[]>()
  for (const room of props.rooms) {
    const list = byFloor.get(room.floor)
    if (list) list.push(room)
    else byFloor.set(room.floor, [room])
  }
  return [...byFloor.entries()]
    .sort(([a], [b]) => b - a)
    .map(([floor, rooms]) => ({
      floor,
      tiles: [...rooms].sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, 'vi', { numeric: true })).map(toTile),
    }))
})
</script>

<template>
  <div class="space-y-3 sm:space-y-2">
    <section
      v-for="{ floor, tiles } in floors"
      :key="floor"
      :data-floor="floor"
      class="grid gap-2 sm:grid-cols-[4rem_minmax(0,1fr)] sm:items-center"
    >
      <h3 class="text-xs font-normal text-ui-muted">Tầng {{ floor }}</h3>
      <ul class="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
        <li v-for="{ room, label, tile, text } in tiles" :key="room.id">
          <NuxtLink
            :to="roomPath(room)"
            class="block h-full rounded-lg border px-3 py-2 transition-colors hover:border-ui-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
            :class="tile"
          >
            <span class="block truncate text-sm font-semibold text-ui-primary">{{ room.roomNumber }}</span>
            <span class="block text-xs" :class="text">{{ label }}</span>
          </NuxtLink>
        </li>
      </ul>
    </section>
  </div>
</template>
