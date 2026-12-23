import { describe, it, expect } from 'vitest'
import { isOverdueInvoice } from '~/utils/billing/overdue'
import { propertyFixture } from '../../__fixtures__/property/buildings'
import {
  BI_02_TARGET,
  BI_AS_OF,
  BI_CANONICAL,
  biFinanceFixture,
  toDashboardSnapshot,
  toInvoiceBrowseRows,
} from '../../__fixtures__/property/finance'
import { buildScaleFixture } from '../../__fixtures__/property/scale'

const live = biFinanceFixture.invoices.filter(i => i.status !== 'void')
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

describe('BI finance fixture', () => {
  it('matches the canonical totals of brief §5.3', () => {
    expect(sum(live.map(i => i.total_amount))).toBe(BI_CANONICAL.issuedVnd)
    expect(sum(live.map(i => i.paid_amount))).toBe(BI_CANONICAL.collectedVnd)
    expect(sum(live.map(i => i.balance_amount))).toBe(BI_CANONICAL.outstandingVnd)
    const rate = BI_CANONICAL.collectedVnd / BI_CANONICAL.issuedVnd
    expect(BI_CANONICAL.collectionRate).toBe(sum(live.map(i => i.paid_amount)) / sum(live.map(i => i.total_amount)))
    expect(BI_CANONICAL.collectionRate).toBeCloseTo(rate, 12)
    // Brief §5.3: 87,2% rounded to one decimal; occupancy 87,5%.
    expect(Math.round(BI_CANONICAL.collectionRate * 1000) / 10).toBe(87.2)
    expect(Math.round((BI_CANONICAL.occupancy.occupied / BI_CANONICAL.occupancy.total) * 1000) / 10).toBe(87.5)
    expect(BI_CANONICAL.occupancy).toEqual({ total: 48, occupied: 42 })
  })

  it('has six unpaid invoices of which three are overdue on 19/12/2026', () => {
    const unpaid = live.filter(i => i.balance_amount > 0)
    expect(unpaid).toHaveLength(6)
    const overdue = unpaid.filter(i => i.overdue_date !== null && i.overdue_date < BI_AS_OF)
    expect(overdue).toHaveLength(3)
    expect(sum(overdue.map(i => i.balance_amount))).toBe(9_500_000)
  })

  it('matches each building row', () => {
    const idOf = { vinhTan: 'building-vinh-tan', thaoDien: 'building-thao-dien', binhThanh: 'building-binh-thanh' } as const
    for (const key of Object.keys(idOf) as Array<keyof typeof idOf>) {
      const rows = live.filter(i => i.building_id === idOf[key])
      const expected = BI_CANONICAL.byBuilding[key]
      expect(sum(rows.map(i => i.paid_amount))).toBe(expected.collectedVnd)
      expect(sum(rows.map(i => i.balance_amount))).toBe(expected.outstandingVnd)
      expect(sum(rows.filter(i => i.overdue_date !== null && i.overdue_date < BI_AS_OF).map(i => i.balance_amount)))
        .toBe(expected.overdueVnd)
    }
    expect(BI_CANONICAL.byBuilding.vinhTan).toMatchObject({ collectedVnd: 52_500_000, outstandingVnd: 6_200_000, overdueVnd: 3_200_000 })
    expect(BI_CANONICAL.byBuilding.thaoDien).toMatchObject({ collectedVnd: 30_000_000, outstandingVnd: 7_000_000, overdueVnd: 3_500_000 })
    expect(BI_CANONICAL.byBuilding.binhThanh).toMatchObject({ collectedVnd: 42_000_000, outstandingVnd: 5_000_000, overdueVnd: 2_800_000 })
  })

  it('keeps BI-02 room 101 Vĩnh Tân in period 10/2026 with 3.200.000 outstanding', () => {
    const hit = biFinanceFixture.invoices.find(i =>
      i.building_id === BI_02_TARGET.buildingId
      && i.room_number === BI_02_TARGET.roomNumber
      && `${i.period_year}-${i.period_month}` === '2026-10')
    expect(hit?.balance_amount).toBe(BI_02_TARGET.balanceVnd)
    expect(BI_02_TARGET.balanceVnd).toBe(3_200_000)
  })

  it('covers BI-06', () => {
    const all = biFinanceFixture.invoices
    expect(all.filter(i => i.status === 'partial')).toHaveLength(1)
    const voided = all.filter(i => i.status === 'void')
    expect(voided).toHaveLength(1)
    const reissued = all.find(i => i.id === voided[0]!.superseded_by_invoice_id)
    expect(reissued?.supersedes_invoice_id).toBe(voided[0]!.id)
    expect(voided[0]!.id.endsWith('-void')).toBe(true)
    const dec2026 = all.filter(i => i.period_year === 2026 && i.period_month === 12 && i.due_date.startsWith('2027'))
    expect(dec2026).toHaveLength(1)
    expect(dec2026[0]!.overdue_date.startsWith('2027')).toBe(true)
    for (const invoice of all) {
      const paid = sum(biFinanceFixture.payments.filter(p => p.invoice_id === invoice.id).map(p => p.amount))
      expect(paid).toBe(invoice.paid_amount)
    }
    expect(biFinanceFixture.periods.filter(p => p.status === 'collecting').every(p => p.period_month === 12)).toBe(true)
    expect(biFinanceFixture.periods.filter(p => p.status === 'closed').every(p => p.period_month !== 12)).toBe(true)
  })

  it('room numbers are unique per building and start at 101', () => {
    for (const building of Object.values(propertyFixture)) {
      const numbers = building.rooms.map(r => r.room_number)
      expect(new Set(numbers).size).toBe(numbers.length)
      expect(numbers[0]).toBe('101')
      expect(numbers[numbers.length - 1]).toBe(String(100 + numbers.length))
    }
  })

  it('the shared overdue rule over toInvoiceBrowseRows() returns 3 rows', () => {
    const rows = toInvoiceBrowseRows().filter(r =>
      isOverdueInvoice({ status: r.status, balance: r.balance_amount, overdueDate: r.overdue_date }, BI_AS_OF))
    expect(rows).toHaveLength(3)
    expect(rows.every(r => r.status === 'issued')).toBe(true)
  })

  it('toDashboardSnapshot has the repository shape', () => {
    const snapshot = toDashboardSnapshot()
    expect(snapshot.buildings).toHaveLength(3)
    expect(snapshot.buildings[0]).toEqual({ id: 'building-vinh-tan', slug: 'vinh-tan', name: 'Vĩnh Tân' })
    expect(snapshot.rooms).toHaveLength(48)
    expect(snapshot.periods).toHaveLength(9)
    expect(snapshot.invoices[0]!.invoice_charges[0]!.charge_type).toBe('rent')
    expect(toDashboardSnapshot({ buildings: ['vinhTan'] }).rooms).toHaveLength(16)
  })

  it('buildScaleFixture returns the counts of brief §8.3 and is deterministic', () => {
    const expected = {
      S: { buildings: 5, rooms: 100, invoices: 2_400 },
      M: { buildings: 20, rooms: 500, invoices: 12_000 },
      L: { buildings: 50, rooms: 1_500, invoices: 36_000 },
    } as const
    for (const size of ['S', 'M', 'L'] as const) {
      const a = buildScaleFixture(size)
      expect(a.counts).toEqual(expected[size])
      expect(a.snapshot.buildings).toHaveLength(expected[size].buildings)
      expect(a.snapshot.rooms).toHaveLength(expected[size].rooms)
      expect(a.snapshot.invoices).toHaveLength(expected[size].invoices)
      expect(a.browseRows).toHaveLength(expected[size].invoices)
    }
    const rows = buildScaleFixture('S').snapshot
    expect(rows.rooms).toHaveLength(100)
    const keys = new Set(buildScaleFixture('S').browseRows.map(r => `${r.room_id}|${r.period_year}-${r.period_month}`))
    expect(keys.size).toBe(2_400)
    expect(buildScaleFixture('S')).toEqual(buildScaleFixture('S'))
  })

  it('contains no real-looking personal data', () => {
    for (const invoice of biFinanceFixture.invoices) {
      expect(invoice.tenant_name).toMatch(/^Người thuê mẫu \d{2}$/)
    }
    for (const row of buildScaleFixture('S').browseRows.slice(0, 50)) {
      expect(row.tenant_name).toMatch(/^Người thuê mẫu \d{2,}$/)
    }
  })
})
