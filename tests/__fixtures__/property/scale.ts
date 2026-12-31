import type { InvoiceStatus } from '~/utils/constants/billing'
import { toBrowseRow, type BiInvoice } from './finance'

/** Brief §8.3 sizes. Deterministic: derived from loop indexes only. */
const SIZES = {
  S: { buildings: 5, rooms: 100, invoices: 2_400 },
  M: { buildings: 20, rooms: 500, invoices: 12_000 },
  L: { buildings: 50, rooms: 1_500, invoices: 36_000 },
} as const

/** One invoice per room per period: periods = invoices per building / rooms per building (24 for S, M, L). */

function roomStatus(index: number): 'occupied' | 'available' | 'maintenance' {
  const slot = index % 10
  if (slot < 8) return 'occupied'
  return slot === 8 ? 'available' : 'maintenance'
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0')
}

export function buildScaleFixture(size: 'S' | 'M' | 'L') {
  const spec = SIZES[size]
  const roomsPerBuilding = spec.rooms / spec.buildings
  const periodCount = spec.invoices / spec.buildings / roomsPerBuilding

  const buildings: Array<{ id: string, slug: string, name: string }> = []
  const rooms: Array<{ id: string, status: string, building_id: string, room_number: string }> = []
  const periods: Array<{ id: string, building_id: string, period_year: number, period_month: number, status: string }> = []
  const invoices: BiInvoice[] = []

  for (let b = 1; b <= spec.buildings; b++) {
    const buildingId = `scale-building-${pad(b, 3)}`
    buildings.push({ id: buildingId, slug: `toa-mau-${pad(b, 3)}`, name: `Tòa mẫu ${pad(b, 3)}` })
    for (let r = 0; r < roomsPerBuilding; r++) {
      rooms.push({ id: `${buildingId}-room-${r + 1}`, status: roomStatus(r), building_id: buildingId, room_number: String(101 + r) })
    }
    for (let p = 0; p < periodCount; p++) {
      const year = 2025 + Math.floor(p / 12)
      const m = (p % 12) + 1
      const pid = `${buildingId}-per-${year}${pad(m)}`
      periods.push({ id: pid, building_id: buildingId, period_year: year, period_month: m, status: p < periodCount - 1 ? 'closed' : 'collecting' })
      for (let k = 0; k < roomsPerBuilding; k++) {
        const roomIndex = k
        const total = 3_000_000 + (k % 5) * 500_000
        const slot = k % 10
        const status: InvoiceStatus = slot < 6 ? 'paid' : slot === 6 ? 'partial' : 'issued'
        const paid = status === 'paid' ? total : status === 'partial' ? Math.floor(total / 2) : 0
        const due = `${year}-${pad(m)}-25`
        invoices.push({
          id: `${buildingId}-inv-${year}${pad(m)}-${pad(k, 3)}`,
          invoice_code: `SC-${pad(b, 3)}-${year}${pad(m)}-${pad(k, 3)}`,
          billing_period_id: pid,
          building_id: buildingId,
          room_id: `${buildingId}-room-${roomIndex + 1}`,
          room_number: String(101 + roomIndex),
          period_year: year,
          period_month: m,
          status,
          total_amount: total,
          paid_amount: paid,
          balance_amount: total - paid,
          due_date: due,
          overdue_date: due,
          supersedes_invoice_id: null,
          superseded_by_invoice_id: null,
          tenant_name: `Người thuê mẫu ${pad(roomIndex % 100)}`,
          invoice_charges: [{ charge_type: 'rent', amount: total }],
        })
      }
    }
  }

  const occupied = rooms.filter(r => r.status === 'occupied').length
  const snapshot = {
    buildings,
    rooms: rooms.map(({ id, status, building_id }) => ({ id, status, building_id })),
    tenant_count: occupied,
    active_contract_count: occupied,
    expiring_contract_count: 0,
    urgent_contract_count: 0,
    periods,
    invoices: invoices.map(i => ({
      billing_period_id: i.billing_period_id,
      total_amount: i.total_amount,
      paid_amount: i.paid_amount,
      balance_amount: i.balance_amount,
      status: i.status as string,
      overdue_date: i.overdue_date as string | null,
      invoice_charges: i.invoice_charges.map(c => ({ ...c })),
    })),
  }
  const buildingById = new Map(buildings.map(b => [b.id, b]))
  const browseRows = invoices.map((i) => {
    const row = toBrowseRow(i)
    const b = buildingById.get(i.building_id)
    return { ...row, building_name: b?.name ?? '', building_slug: b?.slug ?? '' }
  })

  return {
    snapshot,
    browseRows,
    counts: { buildings: buildings.length, rooms: rooms.length, invoices: invoices.length },
  }
}
