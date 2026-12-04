import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(resolve(__dirname, '../../../supabase/migrations/20261212100000_profit_sharing_rpcs.sql'), 'utf8').toLowerCase()
const fixture = readFileSync(resolve(__dirname, '../../../supabase/tests/p06-3-profit-sharing-rpcs.sql'), 'utf8').toLowerCase()
const SIGNATURES = [
  'public.profit_share_split(numeric, uuid)',
  'public.save_profit_share_plan(uuid, jsonb)',
  'public.lock_profit_allocation(uuid, jsonb)',
  'public.mutate_profit_distribution(text, uuid, jsonb, uuid)',
]

// PL/pgSQL ends an IF/ELSIF condition at the first top-level THEN, so a CASE there must be parenthesized.
function unparenthesizedCaseInCondition(sql: string): string[] {
  const code = sql.replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''")
  const offenders: string[] = []
  for (const start of code.matchAll(/(?<!end )\b(?:if|elsif)\b/g)) {
    let depth = 0
    for (const token of code.slice(start.index + start[0].length).matchAll(/\(|\)|\b(?:then|case)\b/g)) {
      if (token[0] === '(') depth += 1
      else if (token[0] === ')') depth -= 1
      else if (depth === 0 && token[0] === 'then') break
      else if (depth === 0) {
        offenders.push(code.slice(start.index, start.index + 80))
        break
      }
    }
  }
  return offenders
}

describe('PL/pgSQL parser pitfalls', () => {
  it('flags a CASE directly inside an IF condition', () => {
    const bad = "if a or p - case x when 'a' then array[1] else array[2] end <> '{}' then raise exception 'x'; end if;"
    expect(unparenthesizedCaseInCondition(bad)).toHaveLength(1)
    expect(unparenthesizedCaseInCondition(bad.replace('case x', '(case x').replace('end <>', 'end) <>'))).toHaveLength(0)
  })

  it('has no unparenthesized CASE in any IF/ELSIF condition', () => {
    expect(unparenthesizedCaseInCondition(raw)).toEqual([])
    expect(unparenthesizedCaseInCondition(fixture)).toEqual([])
  })
})

describe('profit sharing RPC migration', () => {
  it('is one transaction with a lock timeout', () => {
    expect(raw.trimStart().startsWith('-- ')).toBe(true)
    expect(raw).toContain('\nbegin;')
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
  })

  it('adds four new functions with hardened grants and no replacement of existing ones', () => {
    expect(raw.match(/create function public\./g)).toHaveLength(4)
    expect(raw).not.toContain('create or replace')
    for (const signature of SIGNATURES) {
      expect(raw).toContain(`revoke all on function ${signature} from public, anon, authenticated;`)
      expect(raw).toContain(`grant execute on function ${signature} to service_role;`)
    }
    expect(raw.match(/set search_path = ''/g)?.length).toBe(4)
    expect(raw.match(/security definer/g)).toHaveLength(3)
    expect(raw.match(/security invoker/g)).toHaveLength(1)
    expect(raw).not.toMatch(/grant execute[^;]* to [^;]*\b(public|anon|authenticated)\b/)
  })

  it('changes no table, policy or data', () => {
    for (const forbidden of ['create table', 'alter table', 'drop ', 'create policy', 'truncate', 'delete from']) {
      expect(raw).not.toContain(forbidden)
    }
  })

  it('serializes with report close/reopen and replays by operation id', () => {
    expect(raw).toContain("format('operations-report:%s:%s:%s', v_building, v_year, v_month)")
    expect(raw).toContain("'profit-share:' || v_building::text")
    expect(raw.match(/where operation_id = v_operation/g)?.length).toBeGreaterThanOrEqual(3)
  })

  it('implements the D-08 rules in SQL', () => {
    expect(raw).toContain('floor(p_amount * l.ratio_bp / 10000)')
    expect(raw).toContain("raise exception 'profit_share_ratio_total'")
    expect(raw).toContain("raise exception 'profit_share_report_changed'")
    expect(raw).toContain("raise exception 'profit_share_over_distributed'")
    expect(raw).toContain("raise exception 'profit_share_has_distributions'")
    expect(raw).toContain("t.source = 'monthly_accrual'")
  })

  it('keeps locking admin-only while plans and distributions allow assigned owners (R9)', () => {
    expect(raw).toContain("if v_role is distinct from 'admin' then raise exception 'profit_share_forbidden'")
    expect(raw.match(/v_role not in \('admin', 'owner'\)/g)).toHaveLength(2)
    expect(raw.match(/public\.user_building_assignments/g)).toHaveLength(2)
  })

  it('re-checks the report before recording a distribution, locking in the same order as lock', () => {
    const mutate = raw.slice(raw.indexOf('create function public.mutate_profit_distribution'))
    const report = mutate.indexOf("format('operations-report:%s:%s:%s', v_building, v_year, v_month)")
    const share = mutate.indexOf("'profit-share:' || v_building::text")
    const replay = mutate.indexOf('where operation_id = v_operation')
    const check = mutate.indexOf("raise exception 'profit_share_report_open'")
    expect(report).toBeGreaterThan(0)
    expect(report).toBeLessThan(share)
    expect(share).toBeLessThan(replay)
    expect(replay).toBeLessThan(check)
    expect(mutate).toContain("raise exception 'profit_share_report_changed'")
    expect(mutate).toContain('v_period.closed_at is distinct from v_alloc_closed')
    expect(mutate).toContain('a.report_closed_at')
  })

  it('rejects recording when the live reserve accrual differs from the locked one', () => {
    const mutate = raw.slice(raw.indexOf('create function public.mutate_profit_distribution'))
    expect(mutate).toContain('a.reserve_accrual into v_allocated, v_alloc_closed, v_alloc_reserve')
    expect(mutate).toContain("t.source = 'monthly_accrual' and t.voided_at is null")
    expect(mutate).toContain("if v_live_reserve is distinct from v_alloc_reserve then raise exception 'profit_share_report_changed'")
    expect(mutate.indexOf('v_live_reserve is distinct')).toBeLessThan(mutate.indexOf('v_paid + v_amount'))
  })

  it('treats a missing expected_closed_at as invalid and lets integrity checks raise in lock', () => {
    expect(raw).toContain("jsonb_typeof(p_payload->'expected_closed_at') is distinct from 'string'")
    const lock = raw.slice(raw.indexOf('create function public.lock_profit_allocation'), raw.indexOf('create function public.mutate_profit_distribution'))
    expect(lock).not.toContain('check_violation')
  })

  it('writes audit rows in the same transaction', () => {
    for (const action of ['building_profit_share_plan.saved', 'building_profit_allocation.locked', 'building_profit_distribution.recorded', 'building_profit_distribution.voided']) {
      expect(raw).toContain(`'${action}'`)
    }
    expect(raw.match(/insert into public\.audit_events/g)).toHaveLength(3)
  })

  it('has balanced parentheses in every statement', () => {
    for (const sql of [raw, fixture]) {
      const code = sql.replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''")
      for (const statement of code.split(';')) {
        expect(statement.split('(').length, statement.trim().slice(0, 80)).toBe(statement.split(')').length)
      }
    }
  })

  it('has balanced dollar quoting', () => {
    expect(raw.match(/\$\$/g)?.length).toBe(8)
    expect(fixture.match(/\$\$/g)?.length).toBe(2)
  })

  it('ships a rollback-only fixture with negative checks', () => {
    expect(fixture).toContain('negative control')
    expect(fixture).toContain('begin;')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(fixture).not.toContain('commit')
    for (let check = 1; check <= 16; check += 1) expect(fixture).toContain(`check ${check}`)
  })
})
