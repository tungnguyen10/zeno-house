import type { ApiSuccess } from '~/types/api'
import type { InventoryItem } from '~/types/inventory'
import type { MeterReading } from '~/types/meter-readings'
import { addDays } from '~/utils/format/date-only'

export const HANDOVER_READING_FIELDS = {
  electricity: 'handover_electricity_reading',
  water: 'handover_water_reading',
} as const
export type HandoverReadingField = typeof HANDOVER_READING_FIELDS[keyof typeof HANDOVER_READING_FIELDS]
export type HandoverReadings = Record<keyof typeof HANDOVER_READING_FIELDS, MeterReading | null>

export async function readHandoverSuggestions(roomId: string, date: string): Promise<HandoverReadings> {
  const empty = { electricity: null, water: null }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || addDays(date, 0) !== date) return empty

  // The endpoint compares dates exclusively. The next day includes the whole handover day.
  const { data } = await apiFetch<ApiSuccess<HandoverReadings>>('/api/meter-readings/latest', {
    query: { room_id: roomId, before_date: addDays(date, 1) },
  })
  function eligible(reading: MeterReading | null | undefined) {
    return reading?.roomId === roomId && reading.readingDate && reading.readingDate <= date ? reading : null
  }
  return { electricity: eligible(data?.electricity), water: eligible(data?.water) }
}

export async function readRoomInventory(roomId: string) {
  const { data } = await apiFetch<ApiSuccess<InventoryItem[]>>(`/api/rooms/${encodeURIComponent(roomId)}/inventory`)
  return (data ?? []).map(item => ({
    name: item.name,
    quantity: item.quantity,
    condition: item.condition,
    unit_value: item.unitValue,
    note: item.note,
  }))
}
