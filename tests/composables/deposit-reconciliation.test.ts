import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useDepositReconciliation, useDepositReconciliationNotice } from '../../app/composables/contracts/useDepositReconciliation'
import type { DepositReconciliationRow } from '../../app/types/deposit-reconciliation'

const fetchMock = vi.fn()
const row = (n: number, shortfall: number): DepositReconciliationRow => ({
  contractId: `00000000-0000-4000-8000-00000000000${n}`,
  contractCode: `HD-${n}`,
  buildingId: 'b1',
  buildingName: 'Tòa A',
  roomLabel: `A10${n}`,
  tenantName: `Khách ${n}`,
  startDate: `2025-0${n}-01`,
  status: 'active',
  agreed: 5_000_000,
  received: 5_000_000 - shortfall,
  shortfall,
})
const rows = [row(1, 3_000_000), row(2, 2_000_000)]

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('apiFetch', fetchMock)
})

async function loaded() {
  fetchMock.mockResolvedValueOnce({ data: rows })
  const state = useDepositReconciliation('b1')
  await state.load()
  return state
}

describe('useDepositReconciliation', () => {
  it('selects every row by default with shortfall amounts and start-date paid_at', async () => {
    const s = await loaded()
    expect(fetchMock).toHaveBeenCalledWith('/api/contracts/deposit-reconciliation', { query: { building_id: 'b1' } })
    expect(s.selectedCount.value).toBe(2)
    expect(s.total.value).toBe(5_000_000)
    expect(s.amounts.value[rows[0]!.contractId]).toBe('3000000')
    expect(s.paidAt.value[rows[1]!.contractId]).toBe('2025-02-01')
    expect(s.canSubmit.value).toBe(true)
  })

  it('exposes the empty state and a load error with retry', async () => {
    fetchMock.mockResolvedValueOnce({ data: [] })
    const s = useDepositReconciliation('')
    await s.load()
    expect(s.rows.value).toEqual([])
    expect(fetchMock).toHaveBeenCalledWith('/api/contracts/deposit-reconciliation', { query: undefined })
    fetchMock.mockRejectedValueOnce(new Error('x'))
    await s.load()
    expect(s.loadError.value).toBeTruthy()
    fetchMock.mockResolvedValueOnce({ data: rows })
    await s.load()
    expect(s.loadError.value).toBeNull()
    expect(s.rows.value).toHaveLength(2)
  })

  it('flags a paid_at after today and blocks submit', async () => {
    const s = await loaded()
    s.paidAt.value[rows[0]!.contractId] = '2999-01-01'
    expect(s.dateError(rows[0]!)).toBe('Ngày thu không được sau hôm nay')
    expect(s.canSubmit.value).toBe(false)
  })

  it('blocks submit for invalid amounts and when nothing is selected', async () => {
    const s = await loaded()
    const id = rows[0]!.contractId
    for (const bad of ['0', '', '3000001', '1.5', '-5']) {
      s.amounts.value[id] = bad
      expect(s.amountError(rows[0]!)).toBeTruthy()
      expect(s.canSubmit.value).toBe(false)
    }
    s.selected.value[id] = false
    expect(s.canSubmit.value).toBe(true)
    s.toggleAll(false)
    expect(s.canSubmit.value).toBe(false)
    expect(await s.submit()).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('posts selected items and reloads on success', async () => {
    const s = await loaded()
    s.amounts.value[rows[1]!.contractId] = '1000000'
    s.selected.value[rows[0]!.contractId] = false
    fetchMock.mockResolvedValueOnce({ data: { replayed: false, created: [] } }).mockResolvedValueOnce({ data: [] })
    expect(await s.submit()).toBe(1)
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/contracts/deposit-reconciliation', {
      method: 'POST',
      body: { operation_id: expect.any(String), items: [{ contract_id: rows[1]!.contractId, amount: 1_000_000, paid_at: '2025-02-01' }] },
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(s.rows.value).toEqual([])
  })

  it('keeps state on error and resends the identical body with the same operation id', async () => {
    const s = await loaded()
    s.amounts.value[rows[0]!.contractId] = '1000000'
    const err = Object.assign(new Error('boom'), { data: { error: { message: 'Vượt quá số còn thiếu' } } })
    fetchMock.mockRejectedValueOnce(err)
    expect(await s.submit()).toBeNull()
    expect(s.submitError.value).toBe('Vượt quá số còn thiếu')
    expect(s.selectedCount.value).toBe(2)
    expect(s.amounts.value[rows[0]!.contractId]).toBe('1000000')
    fetchMock.mockResolvedValueOnce({ data: { replayed: false, created: [] } }).mockResolvedValueOnce({ data: rows })
    await s.submit()
    expect(fetchMock.mock.calls[2]![1].body).toEqual(fetchMock.mock.calls[1]![1].body)
    // an edited amount is a new intent
    s.amounts.value[rows[0]!.contractId] = '2000000'
    fetchMock.mockRejectedValueOnce(new Error('x'))
    await s.submit()
    expect(fetchMock.mock.calls[4]![1].body.operation_id).not.toBe(fetchMock.mock.calls[1]![1].body.operation_id)
  })
})

describe('useDepositReconciliationNotice', () => {
  it('reports the row count and stays at 0 when empty or failing', async () => {
    const n = useDepositReconciliationNotice('b1')
    fetchMock.mockResolvedValueOnce({ data: rows })
    await n.refresh()
    expect(n.count.value).toBe(2)
    fetchMock.mockResolvedValueOnce({ data: [] })
    await n.refresh()
    expect(n.count.value).toBe(0)
    fetchMock.mockResolvedValueOnce({ data: rows })
    await n.refresh()
    fetchMock.mockRejectedValueOnce(new Error('x'))
    await n.refresh()
    expect(n.count.value).toBe(0)
  })
})
