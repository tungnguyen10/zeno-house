import { readFileSync, readdirSync } from 'node:fs'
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

/**
 * Public functions created in `sql` without a matching `revoke ... on function public.<name> ... from` that names
 * public, anon and authenticated. EXECUTE to PUBLIC is a global default that R-019's per-schema default
 * revoke cannot remove, so each later migration has to revoke it itself.
 */
export function unrevokedPublicFunctions(sql: string): string[] {
  const code = withoutComments(sql.toLowerCase())
  const names = [...code.matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.("?)(\w+)\1\s*\(/g)].map(match => match[2]!)
  const revokes = [...code.matchAll(/revoke\s+(?:all|execute)(?:\s+privileges)?\s+on\s+function\s+([^;]*?)\s+from\s+([^;]*);/g)]
  return [...new Set(names)].filter(name => !revokes.some(([, target, from]) => {
    const roles = from!.split(',').map(role => role.trim())
    return new RegExp(`(^|,\\s*)public\\."?${name}"?\\s*\\(`).test(target!)
      && ['public', 'anon', 'authenticated'].every(role => roles.includes(role))
  }))
}

/** Splits on `;`, keeping a dollar-quoted `do` block as one statement. */
function statements(sql: string): string[] {
  return (withoutComments(sql).match(/(?:\$\$[\s\S]*?\$\$|[^;])+/g) ?? []).map(statement => statement.replace(/\s+/g, ' ').trim()).filter(Boolean)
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
    // Every statement besides the transaction frame and the service_role block is a revoke or a default-privilege revoke.
    for (const statement of body.slice(3, -1)) {
      expect(statement, statement).toMatch(/^(revoke |alter default privileges for role postgres in schema public revoke )/)
    }
  })

  it('keeps only the EXECUTE service_role already has, before PUBLIC loses it', () => {
    // A blanket grant would reopen functions earlier migrations closed, such as the unsanitized clone_building_for_qa.
    expect(withoutComments(raw)).not.toMatch(/grant[^;]*on all functions/)
    expect(body[2]).toMatch(/^do \$\$/)
    expect(body[2]).toContain('has_function_privilege(\'service_role\', p.oid, \'execute\')')
    expect(body[2]).toContain('grant execute on function %s to service_role')
    expect(body.slice(2, -1).filter(statement => /\bgrant\b/.test(statement))).toHaveLength(1)
  })

  it('compares the service_role function set before and after in CHECK 5', () => {
    const code = withoutComments(fixture)
    expect(code).toContain('check 5 failed')
    // The set must be captured before the place where the migration body is pasted.
    expect(fixture.indexOf('set_config(\'r019.service_functions_before\'')).toBeGreaterThan(-1)
    expect(fixture.indexOf('set_config(\'r019.service_functions_before\'')).toBeLessThan(fixture.indexOf('migration body goes here'))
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

  it('states that the per-schema default revoke does not cover PUBLIC on future functions', () => {
    expect(raw).toContain('does not cover public')
    expect(raw).toContain('r019-grants-migration.test.ts')
  })

  it('keeps the global PUBLIC default revoke commented out as an owner decision', () => {
    expect(raw).toContain('owner decision at apply time (w5b-4)')
    expect(raw).toMatch(/^-- alter default privileges for role postgres revoke execute on functions from public;$/m)
    expect(withoutComments(raw)).not.toMatch(/alter default privileges for role postgres revoke/)
  })

  it('ships a rollback-only fixture with CHECK 1-5 and a negative control', () => {
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(withoutComments(fixture)).not.toMatch(/\bcommit\b/)
    expect(fixture).toContain('negative control')
    expect(fixture).toContain('set local role authenticated')
    expect(fixture).toContain('set local role service_role')
    expect(fixture).toContain('insufficient_privilege')
    expect(fixture).toContain('public.buildings')
    for (const check of [1, 2, 3, 4, 5]) expect(fixture).toContain(`check ${check} failed`)
  })

  it('runs CHECK 2 first so the negative control fails on CHECK 2', () => {
    const code = withoutComments(fixture)
    const body = code.indexOf('check 2 failed')
    expect(body).toBeGreaterThan(-1)
    expect(body).toBeLessThan(code.indexOf('check 1 failed'))
    expect(body).toBeLessThan(code.indexOf('check 3 failed'))
    expect(fixture).toContain('the first and only error must be')
    // CHECK 1 and CHECK 3 collect failures and raise once.
    expect(code).toContain('failures := failures ||')
    expect(code).toContain('raise exception \'%\', array_to_string(failures')
    expect(code).not.toMatch(/raise exception 'check [13] failed/)
  })

  it('checks every table privilege kind and column-level grants in CHECK 1', () => {
    expect(fixture).toContain('select, insert, update, delete, truncate, references, trigger')
    expect(fixture).toContain('has_any_column_privilege')
  })
})

describe('R-019 future public functions', () => {
  const R019 = '20261220150000'
  const dir = resolve(ROOT, 'supabase/migrations')

  it('detects a public function without its own revoke', () => {
    expect(unrevokedPublicFunctions('create function public.f(a int) returns int language sql as $$ select a $$;')).toEqual(['f'])
    expect(unrevokedPublicFunctions(`create or replace function public.f(a int) returns int language sql as $$ select a $$;
      revoke all on function public.f(int) from anon, authenticated;`)).toEqual(['f'])
    expect(unrevokedPublicFunctions(`create or replace function public.f(a int) returns int language sql as $$ select a $$;
      revoke execute on function public.f(int) from public, anon, authenticated;`)).toEqual([])
    expect(unrevokedPublicFunctions(read('supabase/migrations/20261213090000_list_search_match_ids.sql'))).toEqual([])
  })

  it('every migration after R-019 revokes EXECUTE on the public functions it creates', () => {
    const later = readdirSync(dir).filter(file => file.endsWith('.sql') && file.slice(0, 14) > R019)
    const offenders = later.flatMap(file => unrevokedPublicFunctions(readFileSync(resolve(dir, file), 'utf8')).map(name => `${file}: public.${name}`))
    expect(offenders).toEqual([])
  })
})
