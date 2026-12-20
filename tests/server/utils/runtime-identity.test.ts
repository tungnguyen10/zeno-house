import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  isNonprodDbAcknowledged,
  resetRuntimeIdentityWarningsForTest,
  supabaseProjectRef,
  warnIfProductionOutsideVercel,
} from '../../../server/utils/runtime-identity'

const REF = 'abcdefghij0123456789'
const cfg = (url: unknown, nonprodDbRef: unknown) => ({ nonprodDbRef, public: { supabase: { url } } })

describe('supabaseProjectRef', () => {
  it('returns the lowercase ref of a hosted Supabase URL', () => {
    expect(supabaseProjectRef(`https://${REF}.supabase.co`)).toBe(REF)
    expect(supabaseProjectRef(`https://${REF.toUpperCase()}.supabase.co/`)).toBe(REF)
  })

  it.each([
    ['custom domain', 'https://db.example.com'],
    ['http scheme', `http://${REF}.supabase.co`],
    ['short ref', 'https://abc.supabase.co'],
    ['path suffix', `https://${REF}.supabase.co/rest/v1`],
    ['empty string', ''],
    ['undefined', undefined],
  ])('returns null for %s', (_label, url) => {
    expect(supabaseProjectRef(url)).toBeNull()
  })
})

describe('isNonprodDbAcknowledged', () => {
  const url = `https://${REF}.supabase.co`
  it.each([
    ['matching ref', url, REF, true],
    ['matching ref with case and padding', url, ` ${REF.toUpperCase()} `, true],
    ['different ref', url, 'zzzzzzzzzz0123456789', false],
    ['empty ref', url, '', false],
    ['missing ref', url, undefined, false],
    ['unparseable url', 'https://db.example.com', 'db.example.com', false],
    ['missing url', undefined, '', false],
  ])('%s', (_label, supabaseUrl, ref, expected) => {
    expect(isNonprodDbAcknowledged(cfg(supabaseUrl, ref))).toBe(expected)
  })

  it('is false when the supabase config is absent', () => {
    expect(isNonprodDbAcknowledged({})).toBe(false)
  })
})

describe('warnIfProductionOutsideVercel', () => {
  beforeEach(() => {
    resetRuntimeIdentityWarningsForTest()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it('warns once per process in production outside Vercel', () => {
    warnIfProductionOutsideVercel({ deploymentEnv: 'production' }, {})
    warnIfProductionOutsideVercel({ deploymentEnv: 'production' }, {})
    expect(console.warn).toHaveBeenCalledTimes(1)
    expect(console.warn).toHaveBeenCalledWith('[runtime-identity] production outside Vercel')
  })

  it('stays silent on Vercel and outside production', () => {
    warnIfProductionOutsideVercel({ deploymentEnv: 'production' }, { VERCEL: '1' })
    warnIfProductionOutsideVercel({ deploymentEnv: 'preview' }, {})
    expect(console.warn).not.toHaveBeenCalled()
  })
})
