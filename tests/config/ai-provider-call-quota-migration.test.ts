import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// PR 07 Task 37 (MM-G07, design §13.7 "Quota theo lần gọi"). Static checks only: the migration is a file and is
// NOT applied by this PR. tests/server/security/r019-grants-migration.test.ts also scans it (dated after R-019).
const ROOT = resolve(__dirname, '../..')
const MIGRATION = 'supabase/migrations/20261222090000_ai_provider_call_quota.sql'
const FIXTURE = 'supabase/tests/mm07-ai-provider-call-quota.sql'
const read = (path: string) => existsSync(resolve(ROOT, path)) ? readFileSync(resolve(ROOT, path), 'utf8').toLowerCase() : ''

function withoutComments(sql: string): string {
  return sql.replace(/--.*$/gm, '')
}

function statements(sql: string): string[] {
  return withoutComments(sql).split(';').map(statement => statement.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

const FUNCTIONS = {
  reserve: 'public.reserve_ai_provider_call(text, text, text, text, integer, integer, integer, timestamptz, integer)',
  complete: 'public.complete_ai_provider_call(uuid, text, integer)',
  cleanup: 'public.cleanup_ai_provider_calls(integer)',
}

/** Body of one `create or replace function public.<name>(` up to its closing `$$;`. */
function functionBody(code: string, name: string): string {
  const start = code.indexOf(`create or replace function public.${name}(`)
  if (start < 0) return ''
  const open = code.indexOf('$$', start)
  const close = code.indexOf('$$', open + 2)
  return code.slice(start, close + 2)
}

describe('ai_provider_calls quota migration (file only)', () => {
  const raw = read(MIGRATION)
  const code = withoutComments(raw)
  const body = statements(raw)

  it('exists and is one transaction with a lock timeout', () => {
    expect(raw).not.toBe('')
    expect(body[0]).toBe('begin')
    expect(body[1]).toBe('set local lock_timeout = \'5s\'')
    expect(body.at(-1)).toBe('commit')
    expect(body.filter(statement => statement === 'begin' || statement === 'commit')).toHaveLength(2)
  })

  it('creates the call table with RLS, no client grants and the two indexes', () => {
    expect(code).toContain('create table if not exists public.ai_provider_calls')
    expect(body).toContain('alter table public.ai_provider_calls enable row level security')
    expect(body).toContain('revoke all on table public.ai_provider_calls from public, anon, authenticated')
    expect(body).toContain('grant select, insert, update, delete on table public.ai_provider_calls to service_role')
    for (const column of ['id uuid', 'provider text', 'model text', 'subject_hash text', 'request_id text', 'reserved_at timestamptz', 'outcome text', 'http_status integer', 'completed_at timestamptz']) {
      expect(code).toContain(column)
    }
    expect(code).toMatch(/outcome in \('reserved', 'succeeded', 'failed', 'aborted'\)/)
    expect(code).toMatch(/create index if not exists \w+ on public\.ai_provider_calls \(reserved_at\)/)
    expect(code).toMatch(/create index if not exists \w+ on public\.ai_provider_calls \(subject_hash, reserved_at\)/)
  })

  it('creates three security invoker functions with an empty search_path, revoked from clients and granted to service_role', () => {
    for (const [name, signature] of Object.entries({
      reserve_ai_provider_call: FUNCTIONS.reserve,
      complete_ai_provider_call: FUNCTIONS.complete,
      cleanup_ai_provider_calls: FUNCTIONS.cleanup,
    })) {
      const fn = functionBody(code, name)
      expect(fn, name).not.toBe('')
      expect(fn, name).toContain('security invoker')
      expect(fn, name).toContain('set search_path = \'\'')
      expect(body).toContain(`revoke all on function ${signature} from public, anon, authenticated`)
      expect(body).toContain(`grant execute on function ${signature} to service_role`)
    }
    expect(code).not.toContain('security definer')
  })

  it('serializes reservations with one fixed transaction advisory lock and counts every outcome', () => {
    const reserve = functionBody(code, 'reserve_ai_provider_call')
    expect(reserve).toContain('pg_advisory_xact_lock')
    expect(reserve).toContain('public.ai_provider_circuits')
    for (const reason of ['daily_quota', 'minute_quota', 'user_daily_quota', 'circuit_open']) {
      expect(reserve).toContain(`'${reason}'`)
    }
    // Every outcome counts (failed and aborted calls still spent provider quota).
    expect(reserve).not.toMatch(/outcome\s*(<>|!=|=|in|not in)/)
    expect(reserve).toContain('greatest(')
    // Repo convention: bigint key from hashtextextended(…, 0).
    expect(reserve).toContain('pg_advisory_xact_lock(hashtextextended(\'public.ai_provider_calls\', 0))')
  })

  it('counts system-wide (MM-G07): no provider filter in the count queries; the circuit stays per provider', () => {
    const reserve = functionBody(code, 'reserve_ai_provider_call')
    const counts = [...reserve.matchAll(/select count\(\*\)[^;]*;/g)].map(match => match[0])
    expect(counts).toHaveLength(3)
    for (const count of counts) {
      expect(count, count).not.toMatch(/\.provider\b/)
      expect(count, count).not.toContain('p_provider')
    }
    expect(reserve).toMatch(/from public\.ai_provider_circuits c\s+where c\.provider = p_provider/)
  })

  it('bounds the windows with the DB clock read after the lock (R1-a) and the minute window has no upper bound', () => {
    const reserve = functionBody(code, 'reserve_ai_provider_call')
    expect(reserve).toContain('p_now timestamptz default null')
    const lock = reserve.indexOf('pg_advisory_xact_lock(')
    const clock = reserve.indexOf('v_now := coalesce(p_now, clock_timestamp())')
    expect(lock).toBeGreaterThan(0)
    expect(clock).toBeGreaterThan(lock)
    // After the assignment every window and row stamp uses v_now, never the raw parameter.
    expect(reserve.slice(clock + 'v_now := coalesce(p_now, clock_timestamp())'.length)).not.toMatch(/\bp_now\b/)
    expect(reserve).not.toMatch(/reserved_at\s*<=\s*v_now/)
    expect(reserve).toContain('p_cooldown_seconds integer default 60')
  })

  it('uses a non-trigger-looking alias in cleanup', () => {
    const cleanup = functionBody(code, 'cleanup_ai_provider_calls')
    expect(cleanup).toContain('stale.reserved_at')
    expect(cleanup).not.toMatch(/\bold\b/)
  })

  it('rejects invalid input with AI_PROVIDER_CALL_INPUT_INVALID', () => {
    const reserve = functionBody(code, 'reserve_ai_provider_call')
    expect(reserve).toContain('raise exception \'ai_provider_call_input_invalid\' using errcode = \'p0001\'')
    for (const piece of ['p_daily_limit < 1', 'p_minute_limit < 1', 'p_user_daily_limit < 1', '^[0-9a-f]{64}$', 'p_provider']) {
      expect(reserve).toContain(piece)
    }
    expect(functionBody(code, 'complete_ai_provider_call')).toContain('ai_provider_call_input_invalid')
    expect(functionBody(code, 'cleanup_ai_provider_calls')).toContain('35 days')
  })

  it('does not alter or drop existing tables and does not call the old acquire RPC', () => {
    expect(code).not.toMatch(/\bdrop\b/)
    expect(code).not.toMatch(/\btruncate\b/)
    for (const match of code.matchAll(/alter\s+table\s+([\w.]+)/g)) expect(match[1]).toBe('public.ai_provider_calls')
    expect(code).not.toContain('acquire_ai_provider_request')
    expect(code).not.toContain('ai_global_daily_quotas')
  })

  it('documents that it must not be applied yet and how to roll back', () => {
    expect(raw).toContain('file only')
    expect(raw).toContain('not apply')
    expect(raw).toContain('rollback')
    expect(raw).toContain('mm07-ai-provider-call-quota.sql')
  })
})

describe('ai_provider_calls quota fixture', () => {
  const fixture = read(FIXTURE)
  const code = withoutComments(fixture)

  it('is rollback-only with a fixed p_now', () => {
    expect(fixture).not.toBe('')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(code).not.toMatch(/\bcommit\b/)
    expect(code).toContain('p_now =>')
  })

  it('has CHECK 1-7, the negative control and the concurrency note', () => {
    for (const check of [1, 2, 3, 4, 5, 6, 7]) expect(code).toContain(`check ${check} failed`)
    expect(fixture).toContain('negative control')
    expect(fixture).toContain('pending')
    for (const reason of ['minute_quota', 'daily_quota', 'user_daily_quota', 'circuit_open']) expect(code).toContain(`'${reason}'`)
    expect(code).toContain('public.complete_ai_provider_call(')
  })
})
