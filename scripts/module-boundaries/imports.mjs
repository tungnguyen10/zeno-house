// Extract and resolve import edges from TypeScript/JavaScript source using only Node built-ins.

/**
 * Replace comment bodies and string/template contents with spaces. Quote characters and
 * newlines are kept, so offsets and line numbers stay identical to the original source.
 */
function maskSource(source) {
  const out = source.split('')
  const n = source.length
  const blank = (i) => {
    if (out[i] !== '\n' && out[i] !== '\r') out[i] = ' '
  }
  const regexPrefix = '(,=:[!&|?{};+-*%<>~^'
  let lastSig = ''
  let i = 0
  while (i < n) {
    const c = source[i]
    const next = source[i + 1]
    if (c === '/' && next === '/') {
      while (i < n && source[i] !== '\n') blank(i++)
    } else if (c === '/' && next === '*') {
      blank(i++)
      blank(i++)
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) blank(i++)
      if (i < n) {
        blank(i++)
        blank(i++)
      }
    } else if (c === '\'' || c === '"' || c === '`') {
      i++
      while (i < n && source[i] !== c) {
        // Single and double quoted strings cannot span lines; stop at an unescaped newline.
        if (c !== '`' && source[i] === '\n') break
        if (source[i] === '\\') blank(i++)
        if (i < n) blank(i++)
      }
      if (source[i] === c) i++
      lastSig = c
    } else if (c === '/' && (lastSig === '' || regexPrefix.includes(lastSig))) {
      // Regex literal: mask its body so quotes inside it cannot open a bogus string.
      i++
      let inClass = false
      while (i < n && source[i] !== '\n') {
        const r = source[i]
        if (r === '\\') blank(i++)
        else if (r === '[') inClass = true
        else if (r === ']') inClass = false
        else if (r === '/' && !inClass) break
        if (i < n) blank(i++)
      }
      if (source[i] === '/') i++
      lastSig = ')'
    } else {
      if (!/\s/.test(c)) lastSig = c
      i++
    }
  }
  return out.join('')
}

function lineAt(source, index) {
  let line = 1
  for (let i = 0; i < index; i++) if (source[i] === '\n') line++
  return line
}

/** Read the string literal whose opening quote sits at `quoteIndex` (content masked). */
function readLiteral(source, masked, quoteIndex) {
  const quote = masked[quoteIndex]
  const end = masked.indexOf(quote, quoteIndex + 1)
  if (end === -1) return null
  return source.slice(quoteIndex + 1, end)
}

export function extractImports(source) {
  const masked = maskSource(source)
  const edges = []

  const staticRe = /\bimport\s+(type\s+)?(?:[^;'"`()]*?\bfrom\s*)?(['"])/g
  for (const m of masked.matchAll(staticRe)) {
    const quoteIndex = m.index + m[0].length - 1
    const specifier = readLiteral(source, masked, quoteIndex)
    if (specifier === null) continue
    edges.push({ specifier, kind: 'static', typeOnly: Boolean(m[1]), line: lineAt(source, quoteIndex), at: m.index })
  }

  const reexportRe = /\bexport\s+(type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s*(['"])/g
  for (const m of masked.matchAll(reexportRe)) {
    const quoteIndex = m.index + m[0].length - 1
    const specifier = readLiteral(source, masked, quoteIndex)
    if (specifier === null) continue
    edges.push({ specifier, kind: 'reexport', typeOnly: Boolean(m[1]), line: lineAt(source, quoteIndex), at: m.index })
  }

  const dynamicRe = /\bimport\s*\(\s*(['"`])?/g
  for (const m of masked.matchAll(dynamicRe)) {
    const line = lineAt(source, m.index)
    let specifier = '<expr>'
    if (m[1]) {
      const literal = readLiteral(source, masked, m.index + m[0].length - 1)
      if (literal !== null && !(m[1] === '`' && literal.includes('${'))) specifier = literal
    }
    edges.push({ specifier, kind: 'dynamic', typeOnly: false, line, at: m.index })
  }

  return edges
    .sort((a, b) => a.at - b.at)
    .map(({ specifier, kind, typeOnly, line }) => ({ specifier, kind, typeOnly, line }))
}

const EXTENSIONS = ['', '.ts', '.mjs', '.js', '.vue', '/index.ts']

function normalize(path) {
  const parts = []
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (parts.length === 0) return null
      parts.pop()
    } else {
      parts.push(part)
    }
  }
  return parts.join('/')
}

export function resolveImport(fromFile, specifier, opts) {
  if (specifier === '<expr>') return { type: 'unresolved' }
  if (specifier.startsWith('#')) return { type: 'virtual', name: specifier }

  let base
  if (specifier.startsWith('~~/')) base = specifier.slice(3)
  else if (specifier.startsWith('~/')) base = `app/${specifier.slice(2)}`
  else if (specifier.startsWith('@/')) base = `app/${specifier.slice(2)}`
  else if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const dir = fromFile.includes('/') ? fromFile.slice(0, fromFile.lastIndexOf('/')) : ''
    base = `${dir}/${specifier}`
  } else {
    return { type: 'external' }
  }

  const normalized = normalize(base)
  if (!normalized) return { type: 'unresolved' }
  for (const ext of EXTENSIONS) {
    const candidate = normalized + ext
    if (opts.exists(candidate)) return { type: 'file', path: candidate }
  }
  // ESM-style specifiers name the emitted file (`./x.js`); the source on disk is `./x.ts`.
  const esm = normalized.match(/^(.*)\.(?:js|mjs)$/)
  if (esm && opts.exists(`${esm[1]}.ts`)) return { type: 'file', path: `${esm[1]}.ts` }
  return { type: 'unresolved' }
}
