import { describe, expect, it } from 'vitest'
import { DATA_SCOPE_LABELS } from '~/utils/constants/data-scope'
import { filterByDataScope, matchesDataScope, parseDataScope } from '~/utils/data-scope'
import { dashboardSummaryQuerySchema, dataScopeSchema } from '~/utils/validators/data-scope'
import {
  operationsReportCloseSchema,
  operationsReportViewQuerySchema,
} from '~/utils/validators/operations-report'

const base = { building_id: '00000000-0000-4000-8000-000000000001', period_year: '2026', period_month: '7' }

describe('data scope contract', () => {
  it('defaults every reporting query to real', () => {
    expect(dashboardSummaryQuerySchema.parse({})).toEqual({ data_scope: 'real' })
    expect(operationsReportViewQuerySchema.parse(base).data_scope).toBe('real')
  })

  it('rejects unknown scopes', () => {
    expect(dataScopeSchema.safeParse('test').success).toBe(false)
    expect(dashboardSummaryQuerySchema.safeParse({ data_scope: 'REAL' }).success).toBe(false)
  })

  it('keeps close/reopen inputs free of data scope', () => {
    expect(operationsReportCloseSchema.parse({ ...base, data_scope: 'qa' })).not.toHaveProperty('data_scope')
  })

  it.each([
    [false, 'real', true], [true, 'real', false],
    [false, 'qa', false], [true, 'qa', true],
    [false, 'all', true], [true, 'all', true],
  ] as const)('isQa=%s scope=%s → %s', (isQa, scope, expected) => {
    expect(matchesDataScope(isQa, scope)).toBe(expected)
  })

  it('parses route values safely and filters by flag', () => {
    expect(parseDataScope('qa')).toBe('qa')
    expect(parseDataScope(['all'])).toBe('all')
    expect(parseDataScope('bogus')).toBe('real')
    expect(parseDataScope(undefined)).toBe('real')
    const items = [{ id: 'a', isQa: false }, { id: 'q', isQa: true }]
    expect(filterByDataScope(items, 'real').map(i => i.id)).toEqual(['a'])
    expect(filterByDataScope(items, 'qa').map(i => i.id)).toEqual(['q'])
    expect(filterByDataScope(items, 'all').map(i => i.id)).toEqual(['a', 'q'])
  })

  it('labels every scope in Vietnamese', () => {
    expect(DATA_SCOPE_LABELS).toEqual({ real: 'Dữ liệu thật', qa: 'Dữ liệu QA', all: 'Tất cả' })
  })
})
