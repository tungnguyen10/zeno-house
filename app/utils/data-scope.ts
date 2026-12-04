import type { DataScope } from '~/utils/constants/data-scope'
import { dataScopeSchema } from '~/utils/validators/data-scope'

export function matchesDataScope(isQa: boolean, scope: DataScope): boolean {
  if (scope === 'all') return true
  return scope === 'qa' ? isQa : !isQa
}

export function parseDataScope(value: unknown): DataScope {
  const raw = Array.isArray(value) ? value[0] : value
  const parsed = dataScopeSchema.safeParse(raw ?? undefined)
  return parsed.success ? parsed.data : 'real'
}

export function filterByDataScope<T extends { isQa?: boolean | null }>(items: T[], scope: DataScope): T[] {
  return items.filter(item => matchesDataScope(item.isQa === true, scope))
}

export function nextBuildingForScope(currentId: string | null, scoped: { id: string }[]): string | null {
  if (currentId && scoped.some(b => b.id === currentId)) return currentId
  return scoped[0]?.id ?? null
}
