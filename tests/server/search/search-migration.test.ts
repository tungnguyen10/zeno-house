import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(resolve(__dirname, '../../../supabase/migrations/20261212080000_global_search_unaccent.sql'), 'utf8').toLowerCase()
const fixture = readFileSync(resolve(__dirname, '../../../supabase/tests/p08-3-global-search.sql'), 'utf8').toLowerCase()

describe('global search migration', () => {
  it('is one transaction with a lock timeout', () => {
    expect(raw).toContain('\nbegin;')
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
  })

  it('adds two read-only, hardened, service-role-only functions', () => {
    expect(raw.match(/create function public\./g)).toHaveLength(2)
    expect(raw).not.toContain('create or replace')
    expect(raw.match(/language sql stable security invoker set search_path = ''/g)).toHaveLength(2)
    for (const signature of ['public.search_fold(text)', 'public.search_core_entities(text, text[], uuid[], uuid[], uuid[], integer)']) {
      expect(raw).toContain(`revoke all on function ${signature} from public, anon, authenticated;`)
      expect(raw).toContain(`grant execute on function ${signature} to service_role;`)
    }
  })

  it('folds with the schema-qualified dictionary and never uses like patterns', () => {
    expect(raw).toContain("public.unaccent('public.unaccent'::regdictionary, coalesce(p_value, ''))")
    expect(raw).not.toMatch(/\bi?like\b/)
  })

  it('scopes every entity by the ids it receives and gates email/id by full access', () => {
    expect(raw).toContain('b.id = any(p_building_ids)')
    expect(raw.match(/building_id = any\(p_building_ids\)/g)?.length).toBeGreaterThanOrEqual(3)
    expect(raw).toContain('t.id = any(p_tenant_ids)')
    expect(raw).toContain('t.id = any(p_full_tenant_ids)')
    expect(raw).toContain('public.contract_browse_rows')
    expect(raw).toContain('public.invoice_browse_rows')
  })

  it('changes no data or existing object', () => {
    for (const forbidden of ['insert into', 'update public.', 'delete from', 'truncate', 'drop ', 'alter table', 'create extension']) {
      expect(raw).not.toContain(forbidden)
    }
  })

  it('ships a rollback-only fixture with a negative control', () => {
    expect(fixture).toContain('negative control')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(fixture).not.toContain('commit')
    expect(fixture).toContain('check 7')
  })

  it('fixture asserts contract and invoice scope', () => {
    expect(fixture).toContain('check 8')
    expect(fixture).toContain('check 9')
    expect(fixture).toContain('insert into public.contracts')
    expect(fixture).toContain('insert into public.invoices')
  })
})
