import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useDashboardSummary } from '~/composables/useDashboardSummary'

const useFetchMock = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  useFetchMock.mockReturnValue({ data: ref(null), status: ref('idle'), error: ref(null), refresh: vi.fn() })
  vi.stubGlobal('useFetch', useFetchMock)
})

describe('useDashboardSummary data scope', () => {
  it('defaults to real and follows the selected scope', () => {
    const scope = ref<'real' | 'qa' | 'all'>('real')
    useDashboardSummary(scope)
    const [, options] = useFetchMock.mock.calls[0]!
    expect(toValue(options.query)).toEqual({ data_scope: 'real' })
    scope.value = 'qa'
    expect(toValue(options.query)).toEqual({ data_scope: 'qa' })
    expect(toValue(options.key)).toBe('dashboard-summary:qa')
  })

  it('keeps the legacy call working without a scope', () => {
    useDashboardSummary()
    const [, options] = useFetchMock.mock.calls[0]!
    expect(toValue(options.query)).toEqual({ data_scope: 'real' })
  })
})
