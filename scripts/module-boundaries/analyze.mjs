// Assign files to modules, classify import edges and detect module cycles (Node built-ins only).
import { extractImports, resolveImport } from './imports.mjs'
import { modules as defaultModules, SHARED, ADAPTERS } from './modules.mjs'

const defaultConfig = { modules: defaultModules, shared: SHARED, adapters: ADAPTERS }
const globCache = new Map()

function globToRegExp(glob) {
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') {
        re += '(?:.*/)?'
        i += 2
      } else {
        re += '.*'
        i += 1
      }
    } else if (c === '*') {
      re += '[^/]*'
    } else {
      re += c.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    }
  }
  return new RegExp(`^${re}$`)
}

export function matchGlob(glob, path) {
  let re = globCache.get(glob)
  if (!re) {
    re = globToRegExp(glob)
    globCache.set(glob, re)
  }
  return re.test(path)
}

const specificity = (glob) => glob.replace(/\*/g, '').length

/** Best (longest) match among globs, or -1. */
function bestMatch(globs, path) {
  let best = -1
  for (const g of globs) if (matchGlob(g, path)) best = Math.max(best, specificity(g))
  return best
}

/**
 * Owner of a path: a module name, 'shared', 'adapter' or null. The longest matching glob wins;
 * different owners matching with equal length is a configuration error.
 */
export function ownerOf(path, config = defaultConfig) {
  const candidates = []
  for (const [name, mod] of Object.entries(config.modules)) {
    const len = bestMatch(mod.owns ?? [], path)
    if (len >= 0) candidates.push({ owner: name, len })
    if (mod.entry === path) candidates.push({ owner: name, len: specificity(path) })
  }
  const shared = bestMatch(config.shared ?? [], path)
  if (shared >= 0) candidates.push({ owner: 'shared', len: shared })
  const adapter = bestMatch(config.adapters ?? [], path)
  if (adapter >= 0) candidates.push({ owner: 'adapter', len: adapter })
  if (candidates.length === 0) return null
  const max = Math.max(...candidates.map((c) => c.len))
  const owners = [...new Set(candidates.filter((c) => c.len === max).map((c) => c.owner))]
  if (owners.length > 1) {
    throw new Error(`Ambiguous ownership for ${path}: ${owners.sort().join(', ')}`)
  }
  return owners[0]
}

/** Module owning a route by `apiRoots` (longest match), or null. */
function apiRootOwner(path, config) {
  let best = null
  let bestLen = -1
  for (const [name, mod] of Object.entries(config.modules)) {
    const len = bestMatch(mod.apiRoots ?? [], path)
    if (len > bestLen) {
      best = name
      bestLen = len
    } else if (len >= 0 && len === bestLen && best !== name) {
      throw new Error(`Ambiguous apiRoots for ${path}: ${[best, name].sort().join(', ')}`)
    }
  }
  return best
}

function tarjan(graph) {
  let index = 0
  const stack = []
  const onStack = new Set()
  const idx = new Map()
  const low = new Map()
  const sccs = []
  const visit = (v) => {
    idx.set(v, index)
    low.set(v, index)
    index++
    stack.push(v)
    onStack.add(v)
    for (const w of graph.get(v) ?? []) {
      if (!idx.has(w)) {
        visit(w)
        low.set(v, Math.min(low.get(v), low.get(w)))
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v), idx.get(w)))
      }
    }
    if (low.get(v) === idx.get(v)) {
      const scc = []
      let w
      do {
        w = stack.pop()
        onStack.delete(w)
        scc.push(w)
      } while (w !== v)
      sccs.push(scc)
    }
  }
  for (const v of [...graph.keys()].sort()) if (!idx.has(v)) visit(v)
  return sccs
}

export function analyze(files, opts = {}) {
  const config = opts.config ?? defaultConfig
  const root = opts.root ?? '.'
  // extraFiles are import targets only (existence/ownership); they are never scanned as sources.
  const paths = new Set([...files.map((f) => f.path), ...(opts.extraFiles ?? [])])
  const exists = (rel) => paths.has(rel)

  const ownerCache = new Map()
  const rawOwner = (p) => {
    if (!ownerCache.has(p)) ownerCache.set(p, ownerOf(p, config))
    return ownerCache.get(p)
  }

  const parsed = files.map((f) => {
    const imports = extractImports(f.source)
    const resolved = imports.map((imp) => ({
      imp,
      res: resolveImport(f.path, imp.specifier, { root, exists })
    }))
    return { path: f.path, resolved }
  })

  // Resolve the effective module of every file; adapters need route ownership.
  const effective = new Map()
  const unowned = []
  for (const file of parsed) {
    let owner = rawOwner(file.path)
    if (owner === 'adapter') {
      owner = apiRootOwner(file.path, config)
      if (!owner) {
        const counts = new Map()
        for (const { res } of file.resolved) {
          if (res.type !== 'file') continue
          const o = rawOwner(res.path)
          if (o && o !== 'shared' && o !== 'adapter') counts.set(o, (counts.get(o) ?? 0) + 1)
        }
        const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1])
        if (ranked.length > 0 && (ranked.length === 1 || ranked[0][1] > ranked[1][1])) {
          owner = ranked[0][0]
        } else {
          owner = null
        }
      }
      if (owner) effective.set(file.path, { module: owner, adapter: true })
    } else if (owner) {
      effective.set(file.path, { module: owner, adapter: false })
    }
    if (!effective.has(file.path)) unowned.push(file.path)
  }

  const entryOwner = new Map()
  for (const [name, mod] of Object.entries(config.modules)) {
    if (mod.entry) entryOwner.set(mod.entry, name)
  }

  const edges = []
  const unresolved = []
  for (const file of parsed) {
    const from = effective.get(file.path)
    for (const { imp, res } of file.resolved) {
      if (res.type === 'unresolved') {
        unresolved.push({ from: file.path, specifier: imp.specifier, line: imp.line })
        continue
      }
      if (res.type !== 'file') continue
      if (!from) continue
      const targetRaw = rawOwner(res.path)
      let toModule
      if (entryOwner.has(res.path)) toModule = entryOwner.get(res.path)
      else if (targetRaw === 'shared') toModule = 'shared'
      else if (targetRaw === 'adapter') toModule = apiRootOwner(res.path, config) ?? 'adapter'
      else toModule = targetRaw
      if (!toModule) {
        // Target outside every glob: not a classifiable edge; surface it via unowned.
        if (!unowned.includes(res.path)) unowned.push(res.path)
        continue
      }
      const isEntry = entryOwner.get(res.path) === toModule
      const fromModule = from.module
      let kind
      if (fromModule !== 'shared' && !from.adapter) {
        if (toModule === fromModule) kind = 'internal'
        else if (isEntry) kind = 'public'
        else if (toModule === 'shared') kind = 'shared'
        else kind = 'deep-import'
      } else if (from.adapter) {
        if (isEntry) kind = 'public'
        else if (toModule === 'shared') kind = 'shared'
        else if (toModule === fromModule) kind = 'adapter'
        else kind = 'deep-import'
      } else {
        // shared file
        if (toModule === 'shared') kind = 'internal'
        else if (isEntry) kind = 'public'
        else kind = 'deep-import'
      }
      edges.push({
        from: file.path,
        to: res.path,
        fromModule,
        toModule,
        kind,
        typeOnly: imp.typeOnly,
        line: imp.line
      })
    }
  }

  const graph = new Map()
  for (const e of edges) {
    if ((e.kind !== 'deep-import' && e.kind !== 'public') || e.fromModule === e.toModule) continue
    if (e.fromModule === 'shared' || e.toModule === 'shared') continue
    if (!graph.has(e.fromModule)) graph.set(e.fromModule, new Set())
    if (!graph.has(e.toModule)) graph.set(e.toModule, new Set())
    graph.get(e.fromModule).add(e.toModule)
  }
  const cycles = tarjan(graph)
    .filter((s) => s.length > 1)
    .map((s) => s.sort())
    .sort((a, b) => a.join(',').localeCompare(b.join(',')))

  return { edges, unowned: unowned.sort(), unresolved, cycles }
}
