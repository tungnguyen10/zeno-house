import { describe, expect, it } from 'vitest'
import { assertIsolatedDb, assertTargetAllowed, denyList } from '../../scripts/perf/guard.mjs'

const LOAD = 'abcdefghij0123456789'
const PROD = 'zyxwvutsrq9876543210'
const base = { baseUrl: 'https://load.example.test' }
const good = { PERF_LOAD_ALLOW: 'load.example.test', PERF_LOAD_DB_REF: LOAD, PERF_PRODUCTION_DB_REF: PROD, NUXT_NONPROD_DB_REF: LOAD }
const run = (env: Record<string, string>) => assertIsolatedDb({ ...base, env })

describe('assertTargetAllowed', () => {
  it('denies supabase.co, vercel.app, site url host and MEASURE_DENY_HOSTS', () => {
    const env = { NUXT_PUBLIC_SITE_URL: 'https://app.example.org', MEASURE_DENY_HOSTS: 'shared.example.net' }
    expect(denyList(env)).toEqual(['supabase.co', 'vercel.app', 'shared.example.net', 'app.example.org'])
    for (const host of ['x.supabase.co', 'x.vercel.app', 'app.example.org', 'shared.example.net']) {
      expect(() => assertTargetAllowed({ baseUrl: `https://${host}`, confirmIsolated: true, allowHost: host, env })).toThrow(/deny list/)
    }
    // Built-in suffixes hold with an empty env too.
    expect(() => assertTargetAllowed({ baseUrl: 'https://x.vercel.app', confirmIsolated: true, allowHost: 'x.vercel.app', env: {} })).toThrow(/deny list/)
  })
  it('requires --allow-host for non-local hosts', () => {
    expect(() => assertTargetAllowed({ baseUrl: 'https://load.example.test', confirmIsolated: true, env: {} })).toThrow(/--allow-host/)
    expect(assertTargetAllowed({ baseUrl: 'https://load.example.test', confirmIsolated: true, allowHost: 'load.example.test', env: {} }).hostname).toBe('load.example.test')
    expect(assertTargetAllowed({ baseUrl: 'http://localhost:3000', confirmIsolated: true, env: {} }).hostname).toBe('localhost')
  })
  it('requires the confirmation flag', () => {
    expect(() => assertTargetAllowed({ baseUrl: 'http://localhost', confirmIsolated: false, env: {} })).toThrow(/--i-confirm-isolated-environment/)
  })
})

describe('assertIsolatedDb', () => {
  it('refuses when PERF_LOAD_ALLOW is missing or differs from the host', () => {
    expect(() => run({ ...good, PERF_LOAD_ALLOW: '' })).toThrow(/PERF_LOAD_ALLOW/)
    expect(() => run({ ...good, PERF_LOAD_ALLOW: 'other.example.test' })).toThrow(/PERF_LOAD_ALLOW/)
  })
  it('refuses malformed refs', () => {
    for (const bad of ['short', 'a'.repeat(19), 'a'.repeat(21), 'abcdefghij012345678!']) {
      // Every other condition stays valid, so only the format check of the named variable can fire.
      expect(() => run({ ...good, PERF_LOAD_DB_REF: bad, NUXT_NONPROD_DB_REF: bad }), bad)
        .toThrow(/PERF_LOAD_DB_REF must be a 20-character project ref/)
      expect(() => run({ ...good, PERF_PRODUCTION_DB_REF: bad }), bad)
        .toThrow(/PERF_PRODUCTION_DB_REF must be a 20-character project ref/)
    }
  })
  it('refuses when load ref equals production ref', () => {
    expect(() => run({ ...good, PERF_PRODUCTION_DB_REF: LOAD })).toThrow(/must differ/)
  })
  it('refuses when NUXT_NONPROD_DB_REF differs from PERF_LOAD_DB_REF', () => {
    expect(() => run({ ...good, NUXT_NONPROD_DB_REF: 'qqqqqqqqqqqqqqqqqqqq' })).toThrow(/NUXT_NONPROD_DB_REF/)
    expect(() => run({ ...good, NUXT_NONPROD_DB_REF: '' })).toThrow(/NUXT_NONPROD_DB_REF/)
  })
  it('refuses today\'s setup where NUXT_NONPROD_DB_REF is the production ref', () => {
    expect(() => run({ ...good, NUXT_NONPROD_DB_REF: PROD })).toThrow(/NUXT_NONPROD_DB_REF/)
  })
  it('passes only when all four conditions hold', () => {
    expect(() => run(good)).not.toThrow()
    expect(() => run({ ...good, NUXT_NONPROD_DB_REF: ` ${LOAD.toUpperCase()} ` })).not.toThrow()
  })
  it('refuses a missing or invalid baseUrl even when the env is otherwise valid', () => {
    for (const baseUrl of [undefined, '', 'not a url', 'load.example.test']) {
      expect(() => assertIsolatedDb({ baseUrl, env: good }), String(baseUrl)).toThrow(/PERF_LOAD_ALLOW must be set to exactly the hostname/)
    }
  })
  it('error messages never contain ref values', () => {
    const cases = [
      { ...good, PERF_PRODUCTION_DB_REF: LOAD },
      { ...good, NUXT_NONPROD_DB_REF: PROD },
      { ...good, PERF_LOAD_DB_REF: `${LOAD}x` },
      { ...good, PERF_LOAD_ALLOW: 'other.example.test' },
    ]
    for (const env of cases) {
      let message = ''
      try {
        run(env)
      }
      catch (e) {
        message = (e as Error).message
      }
      expect(message).toMatch(/^Refusing to run:/)
      for (const value of [LOAD, PROD, `${LOAD}x`]) expect(message).not.toContain(value)
    }
  })
})
