import { describe, expect, it } from 'vitest'
import { analyze } from '../../scripts/module-boundaries/analyze.mjs'
import {
  collectViolations,
  compareBaseline,
  buildBaseline,
  mergeBaseline,
  formatFindings,
  renderReport
} from '../../scripts/module-boundaries/baseline.mjs'

type Entry = { from: string, to: string, kind: string, owner: string, reason: string, removeBy: string }
const entry = (kind: string, from: string, to: string, extra: Partial<Entry> = {}): Entry => ({
  from,
  to,
  kind,
  owner: 'team',
  reason: 'legacy',
  removeBy: 'MM-09',
  ...extra
})

const result = (over: Record<string, unknown> = {}) => ({
  edges: [],
  unowned: [],
  unresolved: [],
  cycles: [],
  ...over
})
const deep = (from: string, to: string, line = 1) => ({
  from,
  to,
  fromModule: 'a',
  toModule: 'b',
  kind: 'deep-import',
  typeOnly: false,
  line
})

describe('collectViolations', () => {
  it('collapses duplicate deep-import edges and covers every kind, sorted', () => {
    const v = collectViolations(
      result({
        edges: [deep('server/x.ts', 'server/y.ts', 3), deep('server/x.ts', 'server/y.ts', 9)],
        unowned: ['server/new.ts'],
        unresolved: [{ from: 'server/x.ts', specifier: './gone', line: 2 }],
        cycles: [['a', 'b']]
      })
    )
    expect(v.map((e: Entry) => `${e.kind}|${e.from}|${e.to}`)).toEqual([
      'cycle|a>b|',
      'deep-import|server/x.ts|server/y.ts',
      'unowned|server/new.ts|',
      'unresolved|server/x.ts|./gone'
    ])
  })
})

describe('compareBaseline', () => {
  it('does not report violations present in the baseline', () => {
    const r = result({ edges: [deep('server/x.ts', 'server/y.ts')] })
    const out = compareBaseline(r, [entry('deep-import', 'server/x.ts', 'server/y.ts')])
    expect(out).toEqual({ newViolations: [], stale: [], invalid: [] })
  })

  it('reports violations missing from the baseline as new', () => {
    const r = result({ edges: [deep('server/x.ts', 'server/y.ts')] })
    const out = compareBaseline(r, [])
    expect(out.newViolations).toHaveLength(1)
    expect(out.newViolations[0]).toMatchObject({ kind: 'deep-import', from: 'server/x.ts', to: 'server/y.ts' })
  })

  it('reports baseline entries that no longer occur as stale', () => {
    const base = [entry('deep-import', 'server/x.ts', 'server/y.ts')]
    expect(compareBaseline(result(), base).stale).toEqual(base)
  })

  it('reports entries with missing fields as invalid, and TBD owner only when disallowed', () => {
    const r = result({ unowned: ['server/a.ts', 'server/b.ts', 'server/c.ts'] })
    const base = [
      entry('unowned', 'server/a.ts', '', { owner: '' }),
      entry('unowned', 'server/b.ts', '', { reason: '' }),
      entry('unowned', 'server/c.ts', '', { owner: 'TBD' })
    ]
    expect(compareBaseline(r, base).invalid.map((e: Entry) => e.from)).toEqual(['server/a.ts', 'server/b.ts'])
    expect(compareBaseline(r, base, { allowTbd: false }).invalid.map((e: Entry) => e.from)).toEqual([
      'server/a.ts',
      'server/b.ts',
      'server/c.ts'
    ])
    expect(compareBaseline(r, [entry('unowned', 'server/a.ts', '', { removeBy: '' })]).invalid).toHaveLength(1)
  })

  it('flags a brand-new unowned file as a new violation', () => {
    const out = compareBaseline(result({ unowned: ['server/brand-new.ts'] }), [])
    expect(out.newViolations).toMatchObject([{ kind: 'unowned', from: 'server/brand-new.ts', to: '' }])
  })

  it('treats unresolved specifiers and cycles as violations', () => {
    const r = result({
      unresolved: [{ from: 'server/x.ts', specifier: './gone', line: 2 }],
      cycles: [['a', 'b']]
    })
    expect(compareBaseline(r, []).newViolations.map((e: Entry) => e.kind).sort()).toEqual(['cycle', 'unresolved'])
  })
})

describe('buildBaseline', () => {
  it('seeds TBD owner, sha reason and MM-09 removeBy', () => {
    const [e] = buildBaseline(result({ unowned: ['server/a.ts'] }), 'abc1234')
    expect(e).toEqual({
      from: 'server/a.ts',
      to: '',
      kind: 'unowned',
      owner: 'TBD',
      reason: 'pre-existing at abc1234',
      removeBy: 'MM-09'
    })
  })
})

describe('mergeBaseline', () => {
  it('keeps owner, reason and removeBy of existing keys, seeds only new keys and drops gone keys', () => {
    const existing = [
      entry('deep-import', 'server/a.ts', 'server/b.ts', { owner: 'property', reason: 'kept', removeBy: 'MM-04B' }),
      entry('unowned', 'server/gone.ts', '', { owner: 'ai', reason: 'old', removeBy: 'MM-05A' })
    ]
    const r = result({ edges: [deep('server/a.ts', 'server/b.ts', 7)], unowned: ['server/new.ts'] })
    expect(mergeBaseline(r, existing, 'abc1234')).toEqual([
      { from: 'server/a.ts', to: 'server/b.ts', kind: 'deep-import', owner: 'property', reason: 'kept', removeBy: 'MM-04B' },
      { from: 'server/new.ts', to: '', kind: 'unowned', owner: 'TBD', reason: 'pre-existing at abc1234', removeBy: 'MM-09' }
    ])
  })

  it('equals buildBaseline when there is no existing baseline', () => {
    const r = result({ unowned: ['server/a.ts'] })
    expect(mergeBaseline(r, [], 'abc1234')).toEqual(buildBaseline(r, 'abc1234'))
  })
})

describe('formatFindings', () => {
  const lines = (over: Record<string, unknown>) =>
    formatFindings({ newViolations: [], stale: [], invalid: [], ...over })

  it('tells how to fix a new unowned file', () => {
    const [line] = lines({ newViolations: [{ kind: 'unowned', from: 'server/x.ts', to: '' }] })
    expect(line).toContain('NEW server/x.ts')
    expect(line).toContain('add the file to `owns`/`apiRoots` in scripts/module-boundaries/modules.mjs')
  })

  it('points a new deep import at the target module public entry', () => {
    const [line] = lines({
      newViolations: [{ kind: 'deep-import', from: 'server/services/rooms/a.ts', to: 'server/services/contracts/index.ts', line: 3, toModule: 'leasing' }]
    })
    expect(line).toContain('NEW server/services/rooms/a.ts:3 → server/services/contracts/index.ts (deep-import)')
    expect(line).toContain('import the target module\'s public entry server/domains/leasing/index.ts instead')
  })

  it('falls back to a generic public-entry hint when the target module is unknown', () => {
    const [line] = lines({ newViolations: [{ kind: 'deep-import', from: 'server/a.ts', to: 'server/b.ts' }] })
    expect(line).toContain('server/domains/<module>/index.ts')
  })

  it('tells how to clear a stale entry', () => {
    const [line] = lines({ stale: [{ kind: 'deep-import', from: 'server/a.ts', to: 'server/b.ts' }] })
    expect(line).toContain('STALE server/a.ts → server/b.ts (deep-import)')
    expect(line).toContain('remove this entry from scripts/module-boundaries/baseline.json')
  })

  it('names the missing fields of an invalid entry', () => {
    const [missing, tbd] = lines({
      invalid: [
        { kind: 'unowned', from: 'server/a.ts', to: '', owner: 'x', reason: ' ', removeBy: '' },
        { kind: 'unowned', from: 'server/b.ts', to: '', owner: 'TBD', reason: 'r', removeBy: 'MM-09' }
      ]
    })
    expect(missing).toContain('INVALID server/a.ts')
    expect(missing).toContain('missing reason, removeBy')
    expect(tbd).toContain('owner is TBD')
  })

  it('ends with a summary line when anything failed', () => {
    const out = lines({ stale: [{ kind: 'unowned', from: 'server/a.ts', to: '' }] })
    expect(out.at(-1)).toBe('Module boundaries: 0 new, 1 stale, 0 invalid')
    expect(lines({})).toEqual([])
  })
})

describe('renderReport', () => {
  it('prints matrix, totals and cycles', () => {
    const r = analyze(
      [
        { path: 'server/services/buildings/a.ts', source: "import '../../domains/property/index'\n" },
        { path: 'server/domains/property/index.ts', source: '' }
      ],
      { root: '.' }
    )
    const md = renderReport(r)
    expect(md).toContain('| from \\ to |')
    expect(md).toMatch(/valid/i)
    expect(md).toMatch(/violation/i)
    expect(md).toMatch(/unresolved/i)
    expect(md).toMatch(/cycles/i)
  })
})

describe('analyze extraFiles', () => {
  it('resolves targets from extraFiles without scanning them as sources', () => {
    const r = analyze([{ path: 'server/utils/a.ts', source: "import '~/types/x'\n" }], {
      root: '.',
      extraFiles: ['app/types/x.ts']
    })
    expect(r.unresolved).toEqual([])
    expect(r.edges).toHaveLength(1)
    expect(r.edges[0].to).toBe('app/types/x.ts')
  })
})
