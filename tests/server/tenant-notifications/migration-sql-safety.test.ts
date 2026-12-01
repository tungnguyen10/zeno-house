import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// The parser rewrites multi-argument unnest(a, b) into ROWS FROM (unnest(a), unnest(b)) only when the
// name is unqualified; `pg_catalog.unnest(a, b)` resolves as a normal function call and fails with
// 42883 (function does not exist) at runtime, which static body checks never notice.
const FIRST_BRANCH_MIGRATION = '20261201090000'
const migrationsDir = resolve(process.cwd(), 'supabase/migrations')
const branchMigrations = readdirSync(migrationsDir)
  .filter(name => name.endsWith('.sql') && name.slice(0, 14) >= FIRST_BRANCH_MIGRATION)
  .sort()

/** Top-level argument count of the call whose opening parenthesis is at `open`. */
function topLevelArgumentCount(sql: string, open: number): number {
  let depth = 0
  let commas = 0
  let quoted = false
  for (let index = open; index < sql.length; index++) {
    const char = sql[index]
    if (char === "'") quoted = !quoted
    if (quoted) continue
    if (char === '(' || char === '[') depth++
    else if (char === ')' || char === ']') {
      depth--
      if (depth === 0) return commas + 1
    }
    else if (char === ',' && depth === 1) commas++
  }
  return commas + 1
}

function qualifiedMultiArgumentUnnests(sql: string): string[] {
  const offenders: string[] = []
  for (const match of sql.matchAll(/pg_catalog\s*\.\s*unnest\s*\(/gi)) {
    const open = match.index! + match[0].length - 1
    if (topLevelArgumentCount(sql, open) > 1) {
      offenders.push(sql.slice(match.index!, sql.indexOf('\n', match.index!)).trim())
    }
  }
  return offenders
}

describe('tenant notifications branch migrations', () => {
  it('covers every migration from the inbox foundation onward', () => {
    expect(branchMigrations).toEqual(expect.arrayContaining([
      '20261201090000_tenant_notifications_inbox.sql',
      '20261202090000_tenant_push_subscriptions.sql',
      '20261203090000_tenant_push_dispatch.sql',
      '20261204090000_tenant_announcements.sql',
    ]))
  })

  it('detects a schema-qualified multi-argument unnest', () => {
    expect(qualifiedMultiArgumentUnnests('select * from pg_catalog.unnest(a, b) t(x, y);')).toHaveLength(1)
    expect(qualifiedMultiArgumentUnnests("select * from pg_catalog.unnest(coalesce(a, '{}')) t(x);")).toEqual([])
    expect(qualifiedMultiArgumentUnnests('select * from rows from (pg_catalog.unnest(a), pg_catalog.unnest(b)) t(x, y);')).toEqual([])
  })

  it.each(branchMigrations)('%s never calls pg_catalog.unnest with several arrays', (name) => {
    const sql = readFileSync(resolve(migrationsDir, name), 'utf8')
    expect(qualifiedMultiArgumentUnnests(sql)).toEqual([])
  })
})
