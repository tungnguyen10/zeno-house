import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(resolve(__dirname, '../../../supabase/migrations/20261213080000_audit_policy_scope.sql'), 'utf8').toLowerCase()
const fixture = readFileSync(resolve(__dirname, '../../../supabase/tests/r016-audit-policy-scope.sql'), 'utf8').toLowerCase()
const PROFIT_TYPES = ['building_profit_share_plan', 'building_profit_allocation', 'building_profit_distribution']

function withoutComments(sql: string): string {
  return sql.replace(/--.*$/gm, '')
}

function balanced(text: string): boolean {
  return (text.match(/\(/g) ?? []).length === (text.match(/\)/g) ?? []).length
}

describe('audit policy scope migration (R-016)', () => {
  it('is one transaction with a lock timeout', () => {
    expect(raw).toContain('\nbegin;')
    expect(raw).toContain('set local lock_timeout = \'5s\';')
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
  })

  it('drops the unscoped manager policies, including both insert policies', () => {
    for (const policy of ['audit_events_manager_select', 'audit_events_manager_insert', 'billing_audit_events_manager_select', 'billing_audit_events_manager_insert']) {
      expect(raw).toContain(`drop policy if exists ${policy} on public.`)
    }
    expect(raw).not.toMatch(/create policy \w+_manager_insert/)
  })

  it('creates assigned-building select policies and hides profit-sharing types', () => {
    expect(raw).toContain('create policy audit_events_manager_select_assigned')
    expect(raw).toContain('create policy billing_audit_events_manager_select_assigned')
    expect(raw.match(/create policy \w+_manager_select_assigned/g)).toHaveLength(2)
    expect(raw.match(/for select to authenticated/g)).toHaveLength(2)
    expect(raw.match(/assignment\.user_id = \(select auth\.uid\(\)\)/g)).toHaveLength(2)
    for (const type of PROFIT_TYPES) expect(raw).toContain(`'${type}'`)
  })

  it('changes no grant, function, table or data', () => {
    for (const forbidden of ['grant ', 'revoke ', 'create function', 'create or replace', 'alter table', 'disable row level security', 'insert into', 'update public.', 'delete from']) {
      expect(raw).not.toContain(forbidden)
    }
  })

  it('has balanced parentheses in every statement', () => {
    const statements = withoutComments(raw).split(';').filter(statement => statement.trim())
    expect(statements.length).toBeGreaterThan(5)
    for (const statement of statements) expect(balanced(statement), statement).toBe(true)
    expect(balanced(withoutComments(fixture))).toBe(true)
  })

  it('ships a rollback-only fixture with negative controls', () => {
    expect(fixture).toContain('negative control')
    expect(fixture).toContain('set local role authenticated')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(fixture).not.toContain('commit')
    for (const check of [1, 2, 3, 4, 5]) expect(fixture).toContain(`check ${check} failed`)
  })
})
