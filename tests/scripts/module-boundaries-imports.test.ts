import { describe, expect, it } from 'vitest'
import { extractImports, resolveImport } from '../../scripts/module-boundaries/imports.mjs'

describe('extractImports', () => {
  it('reads a static import', () => {
    expect(extractImports(`import { a } from './x'`)).toEqual([
      { specifier: './x', kind: 'static', typeOnly: false, line: 1 }
    ])
  })

  it('flags type-only imports', () => {
    const [edge] = extractImports(`import type { T } from '~/types/a'`)
    expect(edge).toMatchObject({ specifier: '~/types/a', kind: 'static', typeOnly: true })
  })

  it('uses the line holding `from` for multi-line imports', () => {
    const edges = extractImports(`import {\n a,\n b\n} from '../y'`)
    expect(edges).toEqual([{ specifier: '../y', kind: 'static', typeOnly: false, line: 4 }])
  })

  it('reads re-exports', () => {
    const edges = extractImports(`export { x } from './z'\nexport * from './z'`)
    expect(edges).toEqual([
      { specifier: './z', kind: 'reexport', typeOnly: false, line: 1 },
      { specifier: './z', kind: 'reexport', typeOnly: false, line: 2 }
    ])
  })

  it('reads dynamic imports', () => {
    const edges = extractImports(`const m = await import('./lazy')`)
    expect(edges).toEqual([{ specifier: './lazy', kind: 'dynamic', typeOnly: false, line: 1 }])
  })

  it('reports non-literal dynamic imports as <expr>', () => {
    const edges = extractImports(`\nconst m = await import(name)`)
    expect(edges).toEqual([{ specifier: '<expr>', kind: 'dynamic', typeOnly: false, line: 2 }])
  })

  it('ignores comments and string contents', () => {
    expect(extractImports(`// import x from './no'`)).toEqual([])
    expect(extractImports(`/* import('./no') */`)).toEqual([])
    expect(extractImports(`/*\n import x from './no'\n*/`)).toEqual([])
    expect(extractImports(`const s = "import x from './no'"`)).toEqual([])
    expect(extractImports('const s = `import x from \'./no\'`')).toEqual([])
  })

  it('keeps line numbers after comments and strings', () => {
    const edges = extractImports(`/* a\n b */\nconst s = 'x\\'y'\nimport './after'`)
    expect(edges).toEqual([{ specifier: './after', kind: 'static', typeOnly: false, line: 4 }])
  })

  it('does not let quotes inside regex literals hide later imports', () => {
    const dynamic = extractImports(`v.replace(/"/g, '""')\nconst m = await import('./lazy')`)
    expect(dynamic).toEqual([{ specifier: './lazy', kind: 'dynamic', typeOnly: false, line: 2 }])
    const stat = extractImports(`const r = /['"]/g\nimport { a } from './later'`)
    expect(stat).toEqual([{ specifier: './later', kind: 'static', typeOnly: false, line: 2 }])
  })

  it('ends quoted strings at an unescaped newline', () => {
    const edges = extractImports(`const s = 'broken\nimport x from './after'`)
    expect(edges).toEqual([{ specifier: './after', kind: 'static', typeOnly: false, line: 2 }])
  })

  it('reads side-effect imports', () => {
    expect(extractImports(`import './side-effect'`)).toEqual([
      { specifier: './side-effect', kind: 'static', typeOnly: false, line: 1 }
    ])
  })
})

describe('resolveImport', () => {
  const files = new Set([
    'app/types/a.ts',
    'app/utils/x.ts',
    'server/utils/db.ts',
    'server/repositories/rooms/index.ts',
    'server/a/b.mjs',
    'server/a/c.vue'
  ])
  const opts = { root: '/repo', exists: (p: string) => files.has(p) }

  it('resolves aliases', () => {
    expect(resolveImport('server/x.ts', '~/types/a', opts)).toEqual({ type: 'file', path: 'app/types/a.ts' })
    expect(resolveImport('server/x.ts', '@/utils/x', opts)).toEqual({ type: 'file', path: 'app/utils/x.ts' })
    expect(resolveImport('app/x.ts', '~~/server/utils/db', opts)).toEqual({ type: 'file', path: 'server/utils/db.ts' })
  })

  it('resolves relative paths and directory indexes', () => {
    expect(resolveImport('server/services/rooms/index.ts', '../../repositories/rooms', opts))
      .toEqual({ type: 'file', path: 'server/repositories/rooms/index.ts' })
  })

  it('tries extensions in order', () => {
    expect(resolveImport('server/a/z.ts', './b', opts)).toEqual({ type: 'file', path: 'server/a/b.mjs' })
    expect(resolveImport('server/a/z.ts', './c', opts)).toEqual({ type: 'file', path: 'server/a/c.vue' })
  })

  it('prefers the verbatim path', () => {
    const exact = { root: '/repo', exists: (p: string) => p === 'server/a/b.ts' || p === 'server/a/b.ts.ts' }
    expect(resolveImport('server/a/z.ts', './b.ts', exact)).toEqual({ type: 'file', path: 'server/a/b.ts' })
  })

  it('maps a .js or .mjs specifier to the .ts file when the literal file does not exist', () => {
    const ts = { root: '/repo', exists: (p: string) => p === 'server/a/b.ts' || p === 'server/a/real.mjs' }
    expect(resolveImport('server/a/z.ts', './b.js', ts)).toEqual({ type: 'file', path: 'server/a/b.ts' })
    expect(resolveImport('server/a/z.ts', './b.mjs', ts)).toEqual({ type: 'file', path: 'server/a/b.ts' })
    expect(resolveImport('server/a/z.ts', './real.mjs', ts)).toEqual({ type: 'file', path: 'server/a/real.mjs' })
    expect(resolveImport('server/a/z.ts', './none.js', ts)).toEqual({ type: 'unresolved' })
  })

  it('resolves ~~/shared targets', () => {
    const sh = { root: '/repo', exists: (p: string) => p === 'shared/utils/money.ts' }
    expect(resolveImport('server/x.ts', '~~/shared/utils/money', sh)).toEqual({ type: 'file', path: 'shared/utils/money.ts' })
  })

  it('classifies virtual and external modules', () => {
    expect(resolveImport('server/x.ts', '#imports', opts)).toEqual({ type: 'virtual', name: '#imports' })
    expect(resolveImport('server/x.ts', '#supabase/server', opts)).toEqual({ type: 'virtual', name: '#supabase/server' })
    expect(resolveImport('server/x.ts', 'h3', opts)).toEqual({ type: 'external' })
    expect(resolveImport('server/x.ts', 'node:crypto', opts)).toEqual({ type: 'external' })
    expect(resolveImport('server/x.ts', '@scope/pkg', opts)).toEqual({ type: 'external' })
  })

  it('returns unresolved for missing files and expressions', () => {
    expect(resolveImport('server/x.ts', './missing', opts)).toEqual({ type: 'unresolved' })
    expect(resolveImport('server/x.ts', '<expr>', opts)).toEqual({ type: 'unresolved' })
    expect(resolveImport('server/x.ts', '../../../outside', opts)).toEqual({ type: 'unresolved' })
  })
})
