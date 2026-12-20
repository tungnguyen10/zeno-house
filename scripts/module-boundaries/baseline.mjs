// Baseline ratchet and Markdown report for the module-boundary checker (Node built-ins only).

const keyOf = (e) => `${e.kind}|${e.from}|${e.to}`
const byKey = (a, b) => (keyOf(a) < keyOf(b) ? -1 : keyOf(a) > keyOf(b) ? 1 : 0)

/** Every violation in an analyze() result as { kind, from, to, line? }, deduplicated and sorted. */
export function collectViolations(result) {
  const map = new Map()
  const add = (v) => {
    if (!map.has(keyOf(v))) map.set(keyOf(v), v)
  }
  for (const e of result.edges) {
    if (e.kind === 'deep-import') add({ kind: 'deep-import', from: e.from, to: e.to, line: e.line })
  }
  for (const f of result.unowned) add({ kind: 'unowned', from: f, to: '' })
  for (const u of result.unresolved) {
    add({ kind: 'unresolved', from: u.from, to: u.specifier, line: u.line })
  }
  for (const c of result.cycles) add({ kind: 'cycle', from: c.join('>'), to: '' })
  return [...map.values()].sort(byKey)
}

const blank = (v) => typeof v !== 'string' || v.trim() === ''

export function compareBaseline(result, baseline, { allowTbd = true } = {}) {
  const violations = collectViolations(result)
  const current = new Set(violations.map(keyOf))
  const known = new Set(baseline.map(keyOf))
  const newViolations = violations
    .filter((v) => !known.has(keyOf(v)))
    .map((v) => ({ owner: '', reason: '', removeBy: '', ...v }))
  const stale = baseline.filter((b) => !current.has(keyOf(b))).sort(byKey)
  const invalid = baseline
    .filter(
      (b) => blank(b.owner) || blank(b.reason) || blank(b.removeBy) || (!allowTbd && b.owner === 'TBD')
    )
    .sort(byKey)
  return { newViolations, stale, invalid }
}

export function buildBaseline(result, sha) {
  return collectViolations(result).map((v) => ({
    from: v.from,
    to: v.to,
    kind: v.kind,
    owner: 'TBD',
    reason: `pre-existing at ${sha}`,
    removeBy: 'MM-09'
  }))
}

export function serializeBaseline(entries) {
  return `${JSON.stringify(entries, null, 2)}\n`
}

export function renderReport(result) {
  const counts = new Map()
  const names = new Set()
  const tally = (a, b, kind) => {
    names.add(a)
    names.add(b)
    const k = `${a}|${b}`
    const c = counts.get(k) ?? { public: 0, deep: 0 }
    c[kind]++
    counts.set(k, c)
  }
  let valid = 0
  let violations = 0
  for (const e of result.edges) {
    if (e.kind === 'deep-import') violations++
    else valid++
    if (e.fromModule === e.toModule) continue
    if (e.kind === 'public') tally(e.fromModule, e.toModule, 'public')
    else if (e.kind === 'deep-import') tally(e.fromModule, e.toModule, 'deep')
  }
  const cols = [...names].sort()
  const lines = ['# Module boundary report', '', '## Matrix (public / deep-import edges)', '']
  lines.push(`| from \\ to | ${cols.join(' | ')} |`)
  lines.push(`| --- | ${cols.map(() => '---').join(' | ')} |`)
  for (const r of cols) {
    const cells = cols.map((c) => {
      const v = counts.get(`${r}|${c}`)
      return v ? `${v.public} / ${v.deep}` : '·'
    })
    lines.push(`| ${r} | ${cells.join(' | ')} |`)
  }
  lines.push(
    '',
    '## Totals',
    '',
    `- Valid edges: ${valid}`,
    `- Violation edges (deep-import): ${violations}`,
    `- Unresolved imports: ${result.unresolved.length}`,
    `- Unowned files: ${result.unowned.length}`,
    '',
    '## Cycles',
    ''
  )
  if (result.cycles.length === 0) lines.push('None.')
  else for (const c of result.cycles) lines.push(`- ${[...c, c[0]].join(' → ')}`)
  return `${lines.join('\n')}\n`
}
