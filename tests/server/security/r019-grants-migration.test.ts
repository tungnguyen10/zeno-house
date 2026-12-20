import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// R-019 (MM-G03, V2 W5b-4). Static checks only: the migration is a file and is NOT applied by this PR.
const ROOT = resolve(__dirname, '../../..')
const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8').toLowerCase()
const raw = read('supabase/migrations/20261220150000_r019_revoke_client_grants.sql')
const fixture = read('supabase/tests/r019-client-grants.sql')
const snapshot = read('supabase/verification/r019_client_grants_snapshot.sql')

function withoutComments(sql: string): string {
  return sql.replace(/--.*$/gm, '')
}

function statements(sql: string): string[] {
  return withoutComments(sql).split(';').map(statement => statement.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

describe('R-019 client grant revocation migration', () => {
  const body = statements(raw)

  it('is one transaction with a lock timeout', () => {
    expect(body[0]).toBe('begin')
    expect(body[1]).toBe('set local lock_timeout = \'5s\'')
    expect(body.at(-1)).toBe('commit')
    expect(body.filter(statement => statement === 'begin' || statement === 'commit')).toHaveLength(2)
  })

  it('revokes every client grant in schema public, including default privileges', () => {
    for (const statement of [
      'revoke all on all tables in schema public from anon, authenticated',
      'revoke all on all sequences in schema public from anon, authenticated',
      'revoke execute on all functions in schema public from public, anon, authenticated',
      'grant execute on all functions in schema public to service_role',
      'alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated',
      'alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated',
      'alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated',
    ]) expect(body).toContain(statement)
  })

  it('never takes anything from service_role and touches no other schema or data', () => {
    const code = withoutComments(raw)
    expect(code).not.toMatch(/revoke[^;]*service_role/)
    expect(code).not.toMatch(/\bstorage\./)
    expect(code).not.toMatch(/\bstorage\b/)
    expect(code).not.toMatch(/\bauth\./)
    for (const forbidden of [/\bdrop\b/, /\bdelete\b/, /\bupdate\b/, /\binsert\b/, /\btruncate\b/, /\balter table\b/, /\bcreate\b/, /security definer/]) {
      expect(code).not.toMatch(forbidden)
    }
    // Every statement besides the transaction frame is a revoke, the service_role grant or a default-privilege revoke.
    for (const statement of body.slice(2, -1)) {
      expect(statement, statement).toMatch(/^(revoke |grant execute on all functions in schema public to service_role$|alter default privileges for role postgres in schema public revoke )/)
    }
  })

  it('documents why, the preconditions, that it must not be applied yet, and how to roll back', () => {
    expect(raw).toContain('w5b-4')
    expect(raw).toContain('not apply')
    expect(raw).toContain('precondition')
    expect(raw).toContain('r019_client_grants_snapshot.sql')
    expect(raw).toContain('wave-5-rollback.md')
  })

  it('ships a read-only grant snapshot for rollback', () => {
    const code = statements(snapshot)
    expect(code[0]).toBe('begin transaction read only')
    expect(code.at(-1)).toBe('rollback')
    expect(withoutComments(snapshot)).not.toMatch(/\b(commit|insert|update|delete|grant|revoke|alter|drop|create|truncate)\b/)
    for (const piece of ['grantee', 'privilege_type', 'pg_default_acl', '\'anon\'', '\'authenticated\'', 'public']) {
      expect(snapshot).toContain(piece)
    }
    for (const kind of ['table', 'sequence', 'function']) expect(snapshot).toContain(`'${kind}'`)
  })

  it('ships a rollback-only fixture with CHECK 1-4 and a negative control', () => {
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(withoutComments(fixture)).not.toMatch(/\bcommit\b/)
    expect(fixture).toContain('negative control')
    expect(fixture).toContain('set local role authenticated')
    expect(fixture).toContain('set local role service_role')
    expect(fixture).toContain('insufficient_privilege')
    expect(fixture).toContain('public.buildings')
    for (const check of [1, 2, 3, 4]) expect(fixture).toContain(`check ${check} failed`)
  })
})
