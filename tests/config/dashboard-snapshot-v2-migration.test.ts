import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// PR 05 Task 31 (D2, design §13.5). Static checks only: the migration is a file and is NOT applied by this PR.
const ROOT = resolve(__dirname, '../..')
const MIGRATION = 'supabase/migrations/20261221090000_dashboard_source_snapshot_v2.sql'
const FIXTURE = 'supabase/tests/mm05-dashboard-snapshot-v2.sql'
const read = (path: string) => existsSync(resolve(ROOT, path)) ? readFileSync(resolve(ROOT, path), 'utf8').toLowerCase() : ''

function withoutComments(sql: string): string {
  return sql.replace(/--.*$/gm, '')
}

function statements(sql: string): string[] {
  return withoutComments(sql).split(';').map(statement => statement.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

const SIGNATURE = 'public.dashboard_source_snapshot_v2(uuid[], integer, integer, date, date, date)'

describe('dashboard_source_snapshot_v2 migration (file only)', () => {
  const raw = read(MIGRATION)
  const code = withoutComments(raw)

  it('exists and is one transaction with a lock timeout', () => {
    expect(raw).not.toBe('')
    const body = statements(raw)
    expect(body[0]).toBe('begin')
    expect(body[1]).toBe('set local lock_timeout = \'5s\'')
    expect(body.at(-1)).toBe('commit')
  })

  it('creates only the v2 function, security invoker with an empty search_path', () => {
    expect(code).toMatch(/create or replace function public\.dashboard_source_snapshot_v2\s*\(/)
    expect(code).toContain('security invoker')
    expect(code).toContain('set search_path = \'\'')
    expect(code).not.toContain('security definer')
    // v1 stays untouched: no create of the unsuffixed name.
    expect(code).not.toMatch(/create\s+(or\s+replace\s+)?function\s+public\.dashboard_source_snapshot\s*\(/)
    expect(code).not.toMatch(/\bdrop\b/)
  })

  it('revokes EXECUTE from clients and grants it to service_role (R-019)', () => {
    const body = statements(raw)
    expect(body).toContain(`revoke all on function ${SIGNATURE} from public, anon, authenticated`)
    expect(body).toContain(`grant execute on function ${SIGNATURE} to service_role`)
    // tests/server/security/r019-grants-migration.test.ts also scans this file (it is dated after R-019).
  })

  it('returns only the invoice columns the dashboard reads', () => {
    expect(code).not.toContain('to_jsonb(i)')
    expect(code).not.toContain('to_jsonb(c)')
    expect(code).not.toContain('invoice_profile_snapshot')
    for (const key of ['billing_period_id', 'total_amount', 'paid_amount', 'balance_amount', 'status', 'overdue_date', 'invoice_charges', 'charge_type', 'amount']) {
      expect(code).toContain(`'${key}'`)
    }
  })

  it('carries earlier periods only for payable invoices that still owe money', () => {
    expect(code).toContain('balance_amount > 0')
    expect(code).toContain('\'issued\', \'partial\', \'overdue\'')
    expect(code).toMatch(/period_year < p_current_year/)
    expect(code).toMatch(/\bunion\b/)
  })

  it('ships a rollback-only fixture with CHECK 1-5 and a negative control', () => {
    const fixture = read(FIXTURE)
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(withoutComments(fixture)).not.toMatch(/\bcommit\b/)
    expect(fixture).toContain('negative control')
    expect(fixture).toContain('public.dashboard_source_snapshot_v2(')
    for (const check of [1, 2, 3, 4, 5]) expect(fixture).toContain(`check ${check} failed`)
  })
})
