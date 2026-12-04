import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { useDashboardDataScope } from '~/composables/useDashboardDataScope'

const route = reactive<{ query: Record<string, unknown> }>({ query: {} })
const replace = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  route.query = {}
  vi.stubGlobal('useRoute', () => route)
  vi.stubGlobal('useRouter', () => ({ replace }))
})

describe('useDashboardDataScope', () => {
  it('reads the scope from the route query and falls back to real', () => {
    const scope = useDashboardDataScope()
    expect(scope.value).toBe('real')
    route.query = { data_scope: 'qa' }
    expect(scope.value).toBe('qa')
    route.query = { data_scope: 'bogus' }
    expect(scope.value).toBe('real')
  })

  it('writes qa to the query and removes the param for real', () => {
    route.query = { other: '1' }
    const scope = useDashboardDataScope()
    scope.value = 'qa'
    expect(replace).toHaveBeenLastCalledWith({ query: { other: '1', data_scope: 'qa' } })
    scope.value = 'real'
    expect(replace).toHaveBeenLastCalledWith({ query: { other: '1', data_scope: undefined } })
  })
})
