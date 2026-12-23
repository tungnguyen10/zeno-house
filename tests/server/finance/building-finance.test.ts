import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import { can as realCan } from '../../../server/utils/permissions'
import { BI_AS_OF_INSTANT, toReceivableInputs } from '../../__fixtures__/property/finance'

const repoMocks = vi.hoisted(() => ({ listInvoices: vi.fn(), listPaymentsSince: vi.fn() }))
vi.mock('../../../server/repositories/finance/building-receivables', () => ({ BuildingReceivablesRepository: repoMocks }))

const event = {} as H3Event
const userOf = (role: string) => ({ id: role, app_metadata: { role } }) as unknown as AuthUser

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(BI_AS_OF_INSTANT))
  vi.stubGlobal('can', realCan)
  vi.stubGlobal('useRuntimeConfig', () => ({ buildingFinanceSummary: true }))
  const inputs = toReceivableInputs('vinhTan')
  repoMocks.listInvoices.mockResolvedValue(inputs.invoices)
  repoMocks.listPaymentsSince.mockResolvedValue(inputs.payments)
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('getBuildingFinance with the real permission check', () => {
  it.each(['owner', 'admin', 'manager'])('%s with billing.read gets finance', async (role) => {
    const { getBuildingFinance } = await import('../../../server/domains/finance')
    const result = await getBuildingFinance(event, userOf(role), { buildingId: 'b1' })
    expect(result.finance).toMatchObject({ closingBalanceVnd: 6_200_000 })
  })

  it('a tenant has no billing.read: no finance key and no query', async () => {
    const { getBuildingFinance } = await import('../../../server/domains/finance')
    const result = await getBuildingFinance(event, userOf('tenant'), { buildingId: 'b1' })
    expect(result).toEqual({ warnings: [] })
    expect(repoMocks.listInvoices).not.toHaveBeenCalled()
  })
})
