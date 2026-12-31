import { describe, expect, it } from 'vitest'
import { analyze, ownerOf } from '../../scripts/module-boundaries/analyze.mjs'

const config = {
  modules: {
    a: {
      entry: 'server/domains/a/index.ts',
      owns: ['server/domains/a/**', 'server/services/a/**'],
      apiRoots: ['server/api/a/**']
    },
    b: {
      entry: 'server/domains/b/index.ts',
      owns: ['server/domains/b/**', 'server/services/b/**'],
      apiRoots: ['server/api/b/**']
    }
  },
  shared: ['server/utils/**'],
  adapters: ['server/api/**', 'server/routes/**']
}

const f = (path: string, source = '') => ({ path, source })
const run = (files: Array<{ path: string, source: string }>) => analyze(files, { config, root: '.' })

describe('ownerOf', () => {
  it('returns module, shared, adapter or null', () => {
    expect(ownerOf('server/services/a/x.ts', config)).toBe('a')
    expect(ownerOf('server/domains/b/index.ts', config)).toBe('b')
    expect(ownerOf('server/utils/db.ts', config)).toBe('shared')
    expect(ownerOf('server/api/a/get.ts', config)).toBe('adapter')
    expect(ownerOf('server/other/z.ts', config)).toBeNull()
  })

  it('treats the root shared/ folder as shared in the default config', () => {
    expect(ownerOf('shared/utils/money.ts')).toBe('shared')
  })

  it('longest glob wins and equal-length ties throw', () => {
    const cfg = {
      modules: {
        a: { entry: null, owns: ['server/services/**'] },
        b: { entry: null, owns: ['server/services/b/**'] }
      },
      shared: [],
      adapters: []
    }
    expect(ownerOf('server/services/b/x.ts', cfg)).toBe('b')
    const tie = {
      modules: { a: { entry: null, owns: ['x/**'] }, b: { entry: null, owns: ['x/**'] } },
      shared: [],
      adapters: []
    }
    expect(() => ownerOf('x/y.ts', tie)).toThrow(/Ambiguous/)
  })
})

describe('analyze', () => {
  const base = [
    f('server/services/a/x.ts'),
    f('server/services/b/x.ts'),
    f('server/domains/b/index.ts'),
    f('server/domains/a/index.ts'),
    f('server/utils/db.ts')
  ]

  it('classifies internal, public, deep-import and shared edges', () => {
    const { edges } = run([
      ...base,
      f('server/services/a/y.ts', `import './x'`),
      f('server/services/a/p.ts', `import '../../domains/b/index'`),
      f('server/services/a/d.ts', `import '../b/x'`),
      f('server/services/a/s.ts', `import '../../utils/db'`)
    ])
    const kind = (from: string) => edges.find((e: any) => e.from === from).kind
    expect(kind('server/services/a/y.ts')).toBe('internal')
    expect(kind('server/services/a/p.ts')).toBe('public')
    expect(kind('server/services/a/d.ts')).toBe('deep-import')
    expect(kind('server/services/a/s.ts')).toBe('shared')
  })

  it('classifies adapter edges by the route owner', () => {
    const { edges, unowned } = run([
      ...base,
      f('server/api/b/get.ts', `import '../../services/b/x'\nimport '../../services/a/x'\nimport '../../domains/a/index'`)
    ])
    expect(unowned).toEqual([])
    expect(edges.map((e: any) => [e.to, e.kind, e.fromModule])).toEqual([
      ['server/services/b/x.ts', 'adapter', 'b'],
      ['server/services/a/x.ts', 'deep-import', 'b'],
      ['server/domains/a/index.ts', 'public', 'b']
    ])
  })

  it('falls back to the most-imported module for routes without apiRoots', () => {
    const { edges, unowned } = run([
      ...base,
      f('server/routes/hook.ts', `import '../services/b/x'\nimport '../services/b/x'\nimport '../services/a/x'`)
    ])
    expect(unowned).toEqual([])
    expect(edges.map((e: any) => e.kind)).toEqual(['adapter', 'adapter', 'deep-import'])
    const tie = run([...base, f('server/routes/t.ts', `import '../services/b/x'\nimport '../services/a/x'`)])
    expect(tie.unowned).toEqual(['server/routes/t.ts'])
  })

  it('lists files matching no glob as unowned', () => {
    expect(run([...base, f('server/other/z.ts')]).unowned).toEqual(['server/other/z.ts'])
  })

  it('reports unresolved imports and skips external/virtual ones', () => {
    const { edges, unresolved } = run([
      ...base,
      f('server/services/a/u.ts', `import 'zod'\nimport './missing'\nimport(x)`)
    ])
    expect(edges).toEqual([])
    expect(unresolved.map((u: any) => u.specifier)).toEqual(['./missing', '<expr>'])
  })

  it('detects cycles sorted and keeps typeOnly edges', () => {
    const res = run([
      ...base,
      f('server/services/a/c.ts', `import type { T } from '../b/x'`),
      f('server/services/b/c.ts', `import '../a/x'`)
    ])
    expect(res.cycles).toEqual([['a', 'b']])
    expect(res.edges.find((e: any) => e.from === 'server/services/a/c.ts')).toMatchObject({
      kind: 'deep-import',
      typeOnly: true
    })
  })

  it('has no cycle when only one direction exists', () => {
    expect(run([...base, f('server/services/a/c.ts', `import '../b/x'`)]).cycles).toEqual([])
  })

  it('treats shared files importing modules as deep-import', () => {
    const { edges } = run([...base, f('server/utils/bad.ts', `import '../services/a/x'`)])
    expect(edges[0]).toMatchObject({ fromModule: 'shared', toModule: 'a', kind: 'deep-import' })
  })
})
