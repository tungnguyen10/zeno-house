import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Whole-word statements that write, change schema, or have side effects.
// Kept deliberately broad per the S3/R-006 guard so a single verification
// query can never slip in a write, DDL, or administrative/side-effect call.
const BANNED_WORDS = [
  'insert',
  'update',
  'delete',
  'truncate',
  'alter',
  'create',
  'drop',
  'grant',
  'revoke',
  'call',
  'merge',
  'copy',
  'do',
  'into',
  'lock',
  'refresh',
  'vacuum',
  'comment',
  'set',
  'reindex',
  'cluster',
  'analyze',
  'listen',
  'notify',
  'prepare',
  'execute',
  'begin',
  'commit',
  'rollback',
  'savepoint',
]

// Function/prefix patterns that are side-effecting even though they are not
// plain reserved words (session/advisory locks, sequence mutation, backend
// termination, large-object and dblink access).
const BANNED_PATTERNS = [
  /\bpg_advisory\w*/,
  /\bset_config\b/,
  /\bnextval\b/,
  /\bsetval\b/,
  /\bpg_terminate_backend\b/,
  /\bpg_cancel_backend\b/,
  /\blo_\w+/,
  /\bdblink\w*/,
]

// Strips block (`/* ... */`) and line (`-- ...`) comments, then lowercases
// and trims, so a hidden write statement cannot escape the banned-word scan.
function executableSql(raw: string): string {
  const withoutBlockComments = raw.replace(/\/\*[\s\S]*?\*\//g, ' ')
  const withoutLineComments = withoutBlockComments.replace(/--.*$/gm, '')
  return withoutLineComments.toLowerCase().trim()
}

// Returns every problem found in `sql` (already run through `executableSql`):
// banned words/patterns, not starting with `with`/`select`, and not being
// exactly one statement.
function violations(sql: string): string[] {
  const problems: string[] = []

  for (const word of BANNED_WORDS) {
    if (new RegExp(`\\b${word}\\b`).test(sql)) {
      problems.push(`banned word: ${word}`)
    }
  }

  for (const pattern of BANNED_PATTERNS) {
    if (pattern.test(sql)) {
      problems.push(`banned pattern: ${pattern.source}`)
    }
  }

  if (!/^(with|select)\b/.test(sql)) {
    problems.push('does not start with with/select')
  }

  const semicolonCount = (sql.match(/;/g) ?? []).length
  if (semicolonCount !== 1 || !sql.endsWith(';')) {
    problems.push('not exactly one statement')
  }

  return problems
}

describe('executableSql', () => {
  it('strips block comments, line comments, and lowercases/trims', () => {
    const raw = '  /* block\n comment */ SELECT 1 -- trailing line comment\n'
    expect(executableSql(raw)).toBe('select 1')
  })
})

describe('violations', () => {
  it('has no violations for a clean single select/CTE statement', () => {
    expect(violations(executableSql('with a as (select 1 as x) select x from a;'))).toEqual([])
  })

  const negatives: Record<string, string> = {
    'merge statement': 'merge into t using s on true when matched then delete',
    'copy statement': 'copy t from stdin',
    'do block': 'do $$ begin perform 1; end $$',
    'select into new table': 'select * into t2 from t',
    'set_config call': "select set_config('a','b',false)",
    'pg_advisory_lock call': 'select pg_advisory_lock(1)',
    'nextval call': "select nextval('s')",
    'write hidden before a block comment': '/* hidden */ merge into t using s on true when matched then delete',
    'two statements, both reads': 'select 1; select 2',
    'two statements, second is a write': 'select 1; delete from t',
    'write hidden after an inline block comment': 'select 1 /* noop */ truncate table invoices',
  }

  it.each(Object.entries(negatives))('flags %s', (_label, sql) => {
    expect(violations(executableSql(sql))).not.toEqual([])
  })
})

describe('S3 reconciliation query', () => {
  const raw = readFileSync('supabase/verification/s3_financial_reconciliation.sql', 'utf8')
  const body = executableSql(raw)

  it('contains no write, DDL, or side-effect statement, and is a single read statement', () => {
    expect(violations(body)).toEqual([])
  })

  it('returns the agreed columns', () => {
    expect(body).toContain('as check_name')
    expect(body).toContain('as issue_count')
    expect(body).toContain('as sample_ids')
  })
})
