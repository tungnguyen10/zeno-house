import { describe, expect, it } from 'vitest'
import {
  billingPeriodsPath,
  contextQuery,
  contractCreatePath,
  contractsListPath,
  depositReconciliationPath,
  invoicesListPath,
  isSameQuery,
  mergeContextQuery,
  operationsReportPath,
  readRouteContext,
  roomsListPath,
  tenantAccountsPath,
  tenantsListPath,
  withQuery,
} from '../../app/utils/routes/context'

const B = '8a1efdab-74cc-4c82-b3cb-c56e37382ed3'

describe('route context', () => {
  it('reads canonical keys and ignores malformed values', () => {
    expect(readRouteContext({ building_id: B, period_year: '2026', period_month: '11', data_scope: 'qa' }))
      .toEqual({ buildingId: B, periodYear: 2026, periodMonth: 11, dataScope: 'qa' })
    expect(readRouteContext({ period_year: '26', period_month: '13', data_scope: 'nope' }))
      .toEqual({ buildingId: undefined, periodYear: undefined, periodMonth: undefined, dataScope: 'real' })
    expect(readRouteContext({ period_month: '5' }).periodMonth).toBeUndefined()
  })

  it('falls back to the legacy building and year aliases', () => {
    expect(readRouteContext({ building: 'toa-a', year: '2025' })).toMatchObject({ buildingId: 'toa-a', periodYear: 2025 })
    expect(readRouteContext({ building: 'toa-a', building_id: B }).buildingId).toBe(B)
    expect(readRouteContext({ building_id: [B, 'other'] }).buildingId).toBe(B)
  })

  it('omits empty values, real scope and a month without a year', () => {
    expect(contextQuery({ buildingId: B, periodYear: 2026, periodMonth: 3, dataScope: 'real' }))
      .toEqual({ building_id: B, period_year: '2026', period_month: '3', data_scope: undefined })
    expect(contextQuery({ periodMonth: 3 })).toEqual({ building_id: undefined, period_year: undefined, period_month: undefined, data_scope: undefined })
  })

  it('merges a context into the current query, dropping legacy aliases and keeping other keys', () => {
    expect(mergeContextQuery({ building: 'toa-a', year: '2025', q: 'abc', tab: ['x', 'y'] }, { buildingId: B, periodYear: 2026 }, { status: 'issued' }))
      .toEqual({ q: 'abc', tab: ['x', 'y'], building_id: B, period_year: '2026', status: 'issued' })
    expect(mergeContextQuery({ building_id: B, period_month: '2' }, { buildingId: null })).toEqual({})
  })

  it('compares queries independent of key order', () => {
    expect(isSameQuery({ a: '1', b: ['x'] }, { b: ['x'], a: '1' })).toBe(true)
    expect(isSameQuery({ a: '1' }, { a: '1', b: undefined })).toBe(true)
    expect(isSameQuery({ a: '1' }, { a: '2' })).toBe(false)
  })

  it('builds encoded paths with optional hash', () => {
    expect(withQuery('/dashboard/x', { a: 'b c&d', empty: '', none: undefined, list: ['1', '2'] }, 'top'))
      .toBe('/dashboard/x?a=b+c%26d&list=1&list=2#top')
    expect(withQuery('/dashboard/x', {})).toBe('/dashboard/x')
  })

  it('builds every list and action path from one contract', () => {
    expect(roomsListPath({ buildingId: B })).toBe(`/dashboard/rooms?building_id=${B}`)
    expect(roomsListPath()).toBe('/dashboard/rooms')
    expect(contractsListPath({ buildingId: B, status: ['active'] })).toBe(`/dashboard/contracts?building_id=${B}&status=active`)
    expect(tenantsListPath({ buildingId: B })).toBe(`/dashboard/tenants?building_id=${B}`)
    expect(invoicesListPath({ buildingId: B, periodYear: 2026, periodMonth: 11 }))
      .toBe(`/dashboard/invoices?building_id=${B}&period_year=2026&period_month=11`)
    expect(invoicesListPath({ buildingId: B, periodYear: 2026, periodMonth: 11, status: ['overdue'], allYears: true }))
      .toBe(`/dashboard/invoices?building_id=${B}&period_year=all&status=overdue`)
    expect(billingPeriodsPath({ buildingId: B, periodYear: 2026, status: 'issued' }))
      .toBe(`/dashboard/billing?building_id=${B}&period_year=2026&status=issued`)
    expect(operationsReportPath({ buildingId: B, periodYear: 2026, periodMonth: 11, dataScope: 'qa' }))
      .toBe(`/dashboard/operations-report?building_id=${B}&period_year=2026&period_month=11&data_scope=qa`)
    expect(contractCreatePath({ buildingId: B, roomId: 'toa-a101' })).toBe(`/dashboard/contracts/create?building_id=${B}&room_id=toa-a101`)
    expect(contractCreatePath({ roomId: 'toa-a101' })).toBe('/dashboard/contracts/create?room_id=toa-a101')
    expect(depositReconciliationPath({ buildingId: B })).toBe(`/dashboard/contracts/deposit-reconciliation?building_id=${B}`)
    expect(tenantAccountsPath({ provision: 'nva-2026-0001' })).toBe('/dashboard/settings/tenant-accounts?provision=nva-2026-0001')
    expect(tenantAccountsPath({ q: 'nva-2026-0001' })).toBe('/dashboard/settings/tenant-accounts?q=nva-2026-0001')
  })
})
