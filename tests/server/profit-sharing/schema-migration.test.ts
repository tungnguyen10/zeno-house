import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(resolve(__dirname, '../../../supabase/migrations/20261212090000_profit_sharing_schema.sql'), 'utf8').toLowerCase()
const fixture = readFileSync(resolve(__dirname, '../../../supabase/tests/p06-3-profit-sharing-schema.sql'), 'utf8').toLowerCase()
const TABLES = [
  'building_profit_shareholders', 'building_profit_share_plans', 'building_profit_share_plan_lines',
  'building_profit_allocations', 'building_profit_allocation_lines', 'building_profit_distributions',
]

describe('profit sharing schema migration', () => {
  it('is one transaction with a lock timeout', () => {
    expect(raw.trimStart().startsWith('-- ')).toBe(true)
    expect(raw).toContain('\nbegin;')
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
  })

  it('creates every table locked down to service-role reads', () => {
    for (const table of TABLES) {
      expect(raw).toContain(`create table public.${table} (`)
      expect(raw).toContain(`alter table public.${table} enable row level security;`)
      expect(raw).toContain(`revoke all on table public.${table} from public, anon, authenticated, service_role;`)
      expect(raw).toContain(`grant select on table public.${table} to service_role;`)
    }
    expect(raw).not.toMatch(/create policy|grant (insert|update|delete)/)
  })

  it('enforces the D-08 invariants in constraints', () => {
    expect(raw).toContain('ratio_bp integer not null check (ratio_bp between 1 and 10000)')
    expect(raw).toContain('distributable = greatest(profit_basis - reserve_accrual, 0)')
    expect(raw).toContain('on public.building_profit_share_plan_lines (plan_id) where is_remainder_recipient')
    expect(raw).toContain('on public.building_profit_allocations (building_id, period_year, period_month) where superseded_at is null')
    expect(raw).toContain('on public.building_profit_share_plans (building_id, effective_year, effective_month) where voided_at is null')
    expect(raw).toContain('foreign key (building_id, shareholder_id) references public.building_profit_shareholders (building_id, id)')
  })

  it('only extends the audit allowlist and changes no data or function', () => {
    expect(raw).toContain("''building_profit_share_plan'', ''building_profit_allocation'', ''building_profit_distribution''")
    for (const forbidden of ['insert into', 'update public.', 'delete from', 'truncate', 'drop table', 'create function', 'create or replace']) {
      expect(raw).not.toContain(forbidden)
    }
  })

  it('builds a balanced audit constraint expression', () => {
    const literal = raw.match(/format\('((?:[^']|'')*)'/)?.[1] ?? ''
    expect(literal).toContain('check ((%s) or entity_type in (')
    expect(literal.trimEnd().endsWith("''building_profit_distribution''))")).toBe(true)
    const stripped = literal.replace(/''[^']*''/g, '')
    expect(stripped.split('(').length).toBe(stripped.split(')').length)
  })

  it('has balanced parentheses in every statement', () => {
    for (const sql of [raw, fixture]) {
      const code = sql.replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''")
      for (const statement of code.split(';')) {
        expect(statement.split('(').length, statement.trim().slice(0, 80)).toBe(statement.split(')').length)
      }
    }
  })

  it('ships a rollback-only fixture with negative checks', () => {
    expect(fixture).toContain('negative control')
    expect(fixture).toContain('begin;')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(fixture).not.toContain('commit')
  })
})
