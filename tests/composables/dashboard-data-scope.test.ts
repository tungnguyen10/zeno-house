import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { hasCapability } from '~/utils/constants/permissions'
import { useDashboardDataScope } from '~/composables/useDashboardDataScope'

const route = reactive<{ path: string, query: Record<string, unknown> }>({ path: '/dashboard', query: {} })
const replace = vi.fn()
const role = ref<'admin' | 'manager'>('admin')

beforeEach(() => {
  vi.clearAllMocks()
  route.path = '/dashboard'
  route.query = {}
  role.value = 'admin'
  vi.stubGlobal('useAuthStore', () => ({ can: (capability: string) => hasCapability(role.value, capability) }))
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

  it('ignores the query outside the dashboard home', () => {
    route.query = { data_scope: 'qa' }
    const scope = useDashboardDataScope()
    route.path = '/dashboard/operations-report'
    expect(scope.value).toBe('real')
    route.path = '/dashboard/'
    expect(scope.value).toBe('qa')
  })

  it('writes qa to the query and removes the param for real', () => {
    route.query = { other: '1' }
    const scope = useDashboardDataScope()
    scope.value = 'qa'
    expect(replace).toHaveBeenLastCalledWith({ query: { other: '1', data_scope: 'qa' } })
    scope.value = 'real'
    expect(replace).toHaveBeenLastCalledWith({ query: { other: '1', data_scope: undefined } })
  })

  it('falls back to real for a non-admin with a stale QA link', () => {
    role.value = 'manager'
    route.query = { data_scope: 'qa' }
    const scope = useDashboardDataScope()
    expect(scope.value).toBe('real')
    route.query = { data_scope: 'all' }
    expect(scope.value).toBe('real')
  })
})
