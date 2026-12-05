import { vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import type { PrepaidExpense } from '~/types/operations-report'

const findBuildingById = vi.fn()
const findById = vi.fn()
const listByBuilding = vi.fn()
const listActiveInPeriod = vi.fn()
const markExpiredBefore = vi.fn()
const insert = vi.fn()
const updateById = vi.fn()
const deleteById = vi.fn()
const assertBuildingScope = vi.fn()
const appendAudit = vi.fn()
const canMock = vi.fn()
const assertNoClosedReportsInRange = vi.fn()

vi.mock('../../../server/repositories/buildings', () => ({
  BuildingRepository: { findById: findBuildingById },
}))

vi.mock('../../../server/repositories/operations-report/prepaid-expenses', () => ({
  PrepaidExpenseRepository: {
    findById,
    listByBuilding,
    listActiveInPeriod,
    markExpiredBefore,
    insert,
    updateById,
    deleteById,
  },
}))

vi.mock('../../../server/utils/scope', () => ({
  assertBuildingScope,
}))

vi.mock('../../../server/services/audit', () => ({
  AuditService: { append: appendAudit },
}))

vi.mock('../../../server/services/operations-report/locks', () => ({
  OperationsReportLockService: {
    assertNoClosedReportsInRange,
  },
}))

const owner = { id: 'owner-1', app_metadata: { role: 'owner' } } as AuthUser
const manager = { id: 'manager-1', app_metadata: { role: 'manager' } } as AuthUser

function prepaid(overrides: Partial<PrepaidExpense> = {}): PrepaidExpense {
  return {
    id: 'prepaid-1',
    buildingId: 'building-1',
    name: 'Internet năm',
    category: 'internet',
    totalAmount: 1_000_000,
    totalMonths: 3,
    startDate: '2026-01-01',
    endDate: '2026-04-01',
    monthlyAmount: 333_333,
    status: 'active',
    receiptUrl: null,
    note: null,
    createdBy: 'owner-1',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('PrepaidExpenseService math', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  beforeEach(() => {
    // Exercise deployed mutation behavior with fixture IDs in this suite.
    vi.stubGlobal('useRuntimeConfig', () => ({ deploymentEnv: 'production' }))
    vi.clearAllMocks()
    vi.stubGlobal('can', canMock)
    canMock.mockImplementation((user: AuthUser, capability: string) => {
      if (user.app_metadata.role === 'owner') return true
      if (user.app_metadata.role === 'manager') return capability === 'prepaid-expenses.read'
      return false
    })
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'Building 1' })
    findById.mockResolvedValue(prepaid())
    listByBuilding.mockResolvedValue([prepaid()])
    listActiveInPeriod.mockResolvedValue([prepaid()])
    markExpiredBefore.mockResolvedValue(undefined)
    insert.mockResolvedValue(prepaid())
    updateById.mockResolvedValue(prepaid({ name: 'Internet cập nhật' }))
    deleteById.mockResolvedValue(undefined)
    assertBuildingScope.mockResolvedValue(undefined)
    appendAudit.mockResolvedValue(undefined)
    assertNoClosedReportsInRange.mockResolvedValue(undefined)
  })

  it('computes end date and rounded monthly amount', async () => {
    const { computePrepaidFields } = await import(
      '../../../server/services/operations-report/prepaid-expenses'
    )

    expect(computePrepaidFields({
      total_amount: 1_000_000,
      total_months: 3,
      start_date: '2026-01-01',
    })).toEqual({
      end_date: '2026-04-01',
      monthly_amount: 333_333,
    })
  })

  it('absorbs rounding remainder in the final covered month', async () => {
    const { allocationForPeriod } = await import(
      '../../../server/services/operations-report/prepaid-expenses'
    )
    const item = prepaid()

    expect(allocationForPeriod(item, 2026, 1)).toBe(333_333)
    expect(allocationForPeriod(item, 2026, 2)).toBe(333_333)
    expect(allocationForPeriod(item, 2026, 3)).toBe(333_334)
    expect(
      allocationForPeriod(item, 2026, 1)
      + allocationForPeriod(item, 2026, 2)
      + allocationForPeriod(item, 2026, 3),
    ).toBe(1_000_000)
  })

  it('checks read scope when listing prepaid expenses', async () => {
    const { PrepaidExpenseService } = await import(
      '../../../server/services/operations-report/prepaid-expenses'
    )

    await PrepaidExpenseService.list({} as never, owner, { building_id: 'building-1' })

    expect(markExpiredBefore).not.toHaveBeenCalled()
    expect(findBuildingById).toHaveBeenCalledWith(expect.anything(), 'building-1')
    expect(assertBuildingScope).toHaveBeenCalledWith(expect.anything(), owner, 'building-1', 'read')
    expect(listByBuilding).toHaveBeenCalledWith(expect.anything(), 'building-1')
  })

  it('presents expiry without writing from a read or allocation lookup', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-31T17:30:00Z'))
    const { PrepaidExpenseService } = await import('../../../server/services/operations-report/prepaid-expenses')
    const result = await PrepaidExpenseService.list({} as never, owner, { building_id: 'building-1' })
    expect(result[0]?.status).toBe('expired')
    await expect(PrepaidExpenseService.listActiveAllocations({} as never, 'building-1', 2026, 2))
      .resolves.toEqual([{ id: 'prepaid-1', name: 'Internet năm', category: 'internet', monthlyAmount: 333_333 }])
    expect(listActiveInPeriod).toHaveBeenCalledWith(expect.anything(), 'building-1', '2026-02-01')
    expect(markExpiredBefore).not.toHaveBeenCalled()
    expect(updateById).not.toHaveBeenCalled()
  })

  it.each([
    ['date-expired', prepaid({ endDate: '2026-04-15' })],
    ['stored expired', prepaid({ status: 'expired', endDate: '2026-05-01' })],
    ['cancelled', prepaid({ status: 'cancelled', endDate: '2026-05-01' })],
  ] as const)('rejects updating a %s prepaid expense', async (_, item) => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-04-14T17:30:00Z'))
    findById.mockResolvedValue(item)
    const { PrepaidExpenseService } = await import('../../../server/services/operations-report/prepaid-expenses')

    await expect(
      PrepaidExpenseService.update({} as never, owner, item.id, { name: 'Internet cập nhật' }),
    ).rejects.toMatchObject({ statusCode: 409 })
    expect(updateById).not.toHaveBeenCalled()
    expect(appendAudit).not.toHaveBeenCalled()
  })

  it.each(['expired', 'cancelled'] as const)(
    'rejects a manual status change to %s because allocation is date-driven',
    async (status) => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-02-10T00:00:00Z'))
      const { PrepaidExpenseService } = await import('../../../server/services/operations-report/prepaid-expenses')

      await expect(
        PrepaidExpenseService.update({} as never, owner, 'prepaid-1', { status }),
      ).rejects.toMatchObject({ statusCode: 409 })
      expect(updateById).not.toHaveBeenCalled()
      expect(appendAudit).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['date-expired', prepaid({ endDate: '2026-04-15' })],
    ['stored expired', prepaid({ status: 'expired', endDate: '2026-05-01' })],
    ['cancelled', prepaid({ status: 'cancelled', endDate: '2026-05-01' })],
  ] as const)('rejects deleting a %s prepaid expense', async (_, item) => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-04-14T17:30:00Z'))
    findById.mockResolvedValue(item)
    const { PrepaidExpenseService } = await import('../../../server/services/operations-report/prepaid-expenses')

    await expect(PrepaidExpenseService.delete({} as never, owner, item.id)).rejects.toMatchObject({ statusCode: 409 })
    expect(updateById).not.toHaveBeenCalled()
    expect(deleteById).not.toHaveBeenCalled()
    expect(appendAudit).not.toHaveBeenCalled()
  })

  it('rejects manager prepaid configuration', async () => {
    const { PrepaidExpenseService } = await import(
      '../../../server/services/operations-report/prepaid-expenses'
    )

    await expect(
      PrepaidExpenseService.create({} as never, manager, {
        building_id: 'building-1',
        name: 'Internet năm',
        category: 'internet',
        total_amount: 1_200_000,
        total_months: 12,
        start_date: '2026-01-01',
      }),
    ).rejects.toMatchObject({ statusCode: 403 })
    expect(assertBuildingScope).not.toHaveBeenCalled()
    expect(insert).not.toHaveBeenCalled()
  })

  it('checks write scope and audits create/update/delete', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-15T00:00:00Z'))
    const { PrepaidExpenseService } = await import(
      '../../../server/services/operations-report/prepaid-expenses'
    )

    await PrepaidExpenseService.create({} as never, owner, {
      building_id: 'building-1',
      name: 'Internet năm',
      category: 'internet',
      total_amount: 1_200_000,
      total_months: 12,
      start_date: '2026-01-01',
    })
    await PrepaidExpenseService.update({} as never, owner, 'prepaid-1', {
      name: 'Internet cập nhật',
      total_amount: 900_000,
    })
    findById.mockResolvedValueOnce(prepaid({
      startDate: '2026-08-01',
      endDate: '2026-11-01',
    }))
    await PrepaidExpenseService.delete({} as never, owner, 'prepaid-1')

    expect(assertBuildingScope).toHaveBeenCalledWith(expect.anything(), owner, 'building-1', 'write')
    expect(insert).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        end_date: '2027-01-01',
        monthly_amount: 100_000,
        status: 'active',
      }),
      'owner-1',
    )
    expect(updateById).toHaveBeenCalledWith(
      expect.anything(),
      'prepaid-1',
      expect.objectContaining({
        end_date: '2026-04-01',
        monthly_amount: 300_000,
      }),
    )
    expect(deleteById).toHaveBeenCalledWith(expect.anything(), 'prepaid-1')
    expect(appendAudit).toHaveBeenCalledTimes(3)
  })

  it('cancels an allocated prepaid from the current Vietnam month without locking older periods', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-31T17:30:00Z'))
    findById.mockResolvedValue(prepaid({
      startDate: '2026-06-01',
      endDate: '2026-12-01',
    }))
    updateById.mockResolvedValueOnce(prepaid({
      startDate: '2026-06-01',
      endDate: '2026-08-01',
      status: 'cancelled',
    }))
    const { PrepaidExpenseService } = await import(
      '../../../server/services/operations-report/prepaid-expenses'
    )

    await PrepaidExpenseService.delete({} as never, owner, 'prepaid-1')

    expect(updateById).toHaveBeenCalledWith(expect.anything(), 'prepaid-1', {
      end_date: '2026-08-01',
      status: 'cancelled',
    })
    expect(deleteById).not.toHaveBeenCalled()
    expect(assertNoClosedReportsInRange).toHaveBeenCalledWith(
      expect.anything(),
      'building-1',
      2026,
      8,
      2026,
      8,
    )
    expect(appendAudit).toHaveBeenCalledWith(
      expect.anything(),
      owner,
      expect.objectContaining({
        before_data: expect.objectContaining({ id: 'prepaid-1' }),
        after_data: expect.objectContaining({ status: 'cancelled', endDate: '2026-08-01' }),
      }),
    )
  })

  it('physically deletes a prepaid that has not started by the current Vietnam month', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-31T17:30:00Z'))
    findById.mockResolvedValue(prepaid({
      startDate: '2026-09-01',
      endDate: '2026-12-01',
    }))
    const { PrepaidExpenseService } = await import(
      '../../../server/services/operations-report/prepaid-expenses'
    )

    await PrepaidExpenseService.delete({} as never, owner, 'prepaid-1')

    expect(deleteById).toHaveBeenCalledWith(expect.anything(), 'prepaid-1')
    expect(updateById).not.toHaveBeenCalled()
    expect(assertNoClosedReportsInRange).not.toHaveBeenCalled()
  })
})
