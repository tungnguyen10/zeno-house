import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(resolve(__dirname, '../../../supabase/migrations/20261213090000_list_search_match_ids.sql'), 'utf8').toLowerCase()
const fixture = readFileSync(resolve(__dirname, '../../../supabase/tests/r4-list-search-match-ids.sql'), 'utf8').toLowerCase()
const SIGNATURE = 'public.search_match_ids(text, text, uuid[], uuid[], boolean)'

describe('list search match ids migration (R4)', () => {
  it('is one transaction with a lock timeout and one hardened read-only function', () => {
    expect(raw).toContain('\nbegin;')
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
    expect(raw.match(/create function public\./g)).toHaveLength(1)
    expect(raw).toContain("language sql stable security invoker set search_path = ''")
    expect(raw).toContain(`revoke all on function ${SIGNATURE} from public, anon, authenticated;`)
    expect(raw).toContain(`grant execute on function ${SIGNATURE} to service_role;`)
  })

  it('reuses search_fold, never like patterns, and anchors every building-scoped type', () => {
    expect(raw).toContain('public.search_fold(')
    expect(raw).not.toMatch(/\bi?like\b/)
    expect(raw.match(/= any\(p_building_ids\)/g)?.length).toBeGreaterThanOrEqual(5)
    expect(raw).toContain('limit 401')
  })

  it('gates email and ID number matching by the sensitive arguments', () => {
    expect(raw).toContain('coalesce(p_sensitive_all, false) or t.id = any(p_sensitive_tenant_ids)')
  })

  it('changes no data or existing object', () => {
    for (const forbidden of ['create or replace', 'insert into', 'update public.', 'delete from', 'drop ', 'alter table', 'create extension']) {
      expect(raw).not.toContain(forbidden)
    }
  })

  it('ships a rollback-only fixture with negative controls', () => {
    expect(fixture).toContain('negative control')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(fixture).not.toContain('commit')
  })
})
